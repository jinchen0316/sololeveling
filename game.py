"""遊戲世界觀: gold, shop, inventory, skills, job change, ability points, and gates (dungeons).

All of it is a first draft meant to be tuned. Names and monsters are original.

Rules in one place:
  - Gold: +10 per daily quest done, +50 for clearing all of them, +100 per level gained, plus gate rewards.
    A missed day (after the first) costs 30 gold — the penalty — unless a streak shield covers it.
  - Ability points: 3 per level, put into any stat.
  - Skills: passive, learned automatically the day a stat (points incl. allocated) reaches the threshold.
  - Job change (轉職): from Lv.10 with a 3-day streak. The job boosts its two stats' EXP by 20% from then on.
  - Gates: a goal with HP (e.g. 300 focus minutes in 7 days). The matching actions deal damage.
    Clear before the deadline for EXP + gold; miss it and the gate closes with nothing.
"""

import json
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

FILE = Path(__file__).parent / "data" / "game.json"

# ---------- static content ----------

JOBS = [
    {"id": "sage", "name": "賢者", "stats": ["智力", "感知"], "desc": "以知識為武器。讀得多、想得深。"},
    {"id": "fighter", "name": "武鬥家", "stats": ["力量", "體力"], "desc": "鍛鍊肉體，身體就是最好的裝備。"},
    {"id": "chrono", "name": "時術師", "stats": ["敏捷", "智力"], "desc": "掌控時間與心智，專注就是魔法。"},
    {"id": "artificer", "name": "創造者", "stats": ["魔力", "智力"], "desc": "把想法鍛造成作品。"},
    {"id": "bard", "name": "吟遊詩人", "stats": ["魅力", "魔力"], "desc": "以語言與故事連結人群。"},
    {"id": "wanderer", "name": "旅人", "stats": ["精神", "感知"], "desc": "走過的地方都成為見識。"},
]
JOB_LEVEL, JOB_STREAK, JOB_BONUS = 10, 3, 0.2

SKILLS = [  # id, name, stat, points needed, effect key, value, description
    {"id": "flow", "name": "心流", "stat": "敏捷", "need": 20, "effect": "mult", "value": 0.15, "desc": "敏捷經驗 +15%"},
    {"id": "iron", "name": "鋼鐵之軀", "stat": "力量", "need": 20, "effect": "cap_str", "value": 120, "desc": "運動經驗上限 90 → 120"},
    {"id": "rhythm", "name": "規律作息", "stat": "體力", "need": 20, "effect": "sleep_bonus", "value": 10, "desc": "睡足時體力經驗 +10"},
    {"id": "memory", "name": "博聞強記", "stat": "智力", "need": 20, "effect": "mult", "value": 0.1, "desc": "智力經驗 +10%"},
    {"id": "insight", "name": "遠行者", "stat": "精神", "need": 20, "effect": "mult", "value": 0.1, "desc": "精神（旅遊）經驗 +10%"},
    {"id": "hawkeye", "name": "鷹眼", "stat": "感知", "need": 20, "effect": "cap_per", "value": 90, "desc": "新聞經驗上限 60 → 90"},
    {"id": "muse", "name": "靈感湧現", "stat": "魔力", "need": 20, "effect": "mult", "value": 0.1, "desc": "魔力經驗 +10%"},
    {"id": "silver", "name": "銀舌", "stat": "魅力", "need": 20, "effect": "mult", "value": 0.1, "desc": "魅力經驗 +10%"},
    {"id": "haggle", "name": "議價", "stat": "魅力", "need": 35, "effect": "discount", "value": 0.1, "desc": "商店價格 -10%"},
    {"id": "deep", "name": "深度專注", "stat": "敏捷", "need": 40, "effect": "mult", "value": 0.15, "desc": "敏捷經驗再 +15%"},
    {"id": "stamina", "name": "無盡體力", "stat": "體力", "need": 40, "effect": "mult", "value": 0.15, "desc": "體力經驗 +15%"},
    {"id": "polymath", "name": "博學", "stat": "智力", "need": 40, "effect": "mult", "value": 0.15, "desc": "智力經驗再 +15%"},
]

SYSTEM_ITEMS = [
    {"id": "shield", "name": "連續護符", "price": 300, "kind": "consumable",
     "desc": "錯過每日任務時自動消耗，保住連續天數並免除懲罰"},
    {"id": "xp_boost", "name": "經驗藥水", "price": 500, "kind": "consumable", "desc": "使用當天所有經驗值 ×1.5"},
]
# 收藏品: virtual car models and bottles shown in 3D in the shop's showroom; each can be bought once.
# Car models are Kenney's Car Kit (CC0, web/public/models/cars); bottles are drawn in code.
COLLECTIBLES = [
    *({"id": f"car-{m}", "name": n, "price": p, "kind": "collectible", "cat": "car", "model": m, "rarity": r, "desc": d}
      for m, n, p, r, d in [
        ("sedan", "都會房車", 200, "N", "每天通勤的好夥伴，什麼路都能開。"),
        ("taxi", "黃色計程車", 250, "N", "城市裡最熟悉的身影。"),
        ("van", "露營廂型車", 350, "N", "後座放平，就是一趟說走就走的旅行。"),
        ("hatchback-sports", "熱血掀背", 450, "R", "小車身、大樂趣，山路上的常勝軍。"),
        ("suv", "越野休旅", 500, "R", "高底盤、四輪驅動，週末往山裡跑。"),
        ("police", "巡邏警車", 650, "R", "加裝警示燈與強化底盤的執勤車。"),
        ("ambulance", "救護車", 700, "R", "分秒必爭的白色守護者。"),
        ("sedan-sports", "運動轎跑", 900, "SR", "四門的舒適、跑車的心臟。"),
        ("firetruck", "消防車", 1000, "SR", "雲梯、水帶與一身紅。"),
        ("suv-luxury", "豪華休旅", 1300, "SR", "安靜、寬敞、什麼都有。"),
        ("race", "賽車", 1800, "SSR", "為了每一個彎道的十分之一秒。"),
        ("race-future", "未來概念賽車", 2600, "SSR", "還沒上市的夢想。"),
      ]),
    *({"id": f"drink-{b}", "name": n, "price": p, "kind": "collectible", "cat": "drink", "model": b, "rarity": r, "desc": d}
      for b, n, p, r, d in [
        ("sauvignon", "白蘇維濃", 250, "N", "青草、葡萄柚與清爽的酸度。"),
        ("gin", "倫敦琴酒", 300, "N", "杜松子的松香，調酒的基底。"),
        ("riesling", "麗絲玲", 320, "N", "高瘦的長笛瓶，蜂蜜、白花與礦石。"),
        ("bordeaux", "波爾多紅酒", 400, "R", "卡本內與梅洛的經典調配，黑醋栗與雪松。"),
        ("sake", "純米大吟釀", 450, "R", "一升瓶裡的米香與吟釀香。"),
        ("tequila", "陳年龍舌蘭", 500, "R", "藍色龍舌蘭與橡木桶的焦糖。"),
        ("burgundy", "勃艮第黑皮諾", 650, "SR", "櫻桃、蘑菇與森林地表。"),
        ("port", "陳年波特酒", 700, "SR", "加烈的甜美，飯後一小杯。"),
        ("champagne", "年份香檳", 900, "SR", "細緻綿密的氣泡，慶祝的時刻。"),
        ("whisky", "單一麥芽威士忌", 1100, "SSR", "雪莉桶的果乾與泥煤的煙燻。"),
        ("kaoliang", "陳年高粱", 1200, "SSR", "金門的風土，58 度的純粹。"),
        ("cognac", "XO 干邑", 2400, "SSR", "數十年的橡木桶陳年，水晶瓶裡的琥珀。"),
      ]),
]
DEFAULT_REWARDS = [  # the user's own real-life rewards; editable
    {"id": "r-episode", "name": "看一集喜歡的劇", "price": 150, "kind": "reward", "desc": "自訂獎勵"},
    {"id": "r-book", "name": "買一本想讀的書", "price": 800, "kind": "reward", "desc": "自訂獎勵"},
    {"id": "r-rest", "name": "一整天的休息日", "price": 1500, "kind": "reward", "desc": "自訂獎勵"},
]

# metric key → (label, unit, how one day contributes)
METRICS = {
    "focus": ("專注", "分", lambda m: m["focus"]),
    "exercise": ("運動", "分", lambda m: m["exercise"]),
    "journal": ("日記", "字", lambda m: m["journal"]),
    "knowledge": ("知識筆記", "字", lambda m: m["knowledge"]),
    "creation": ("創作", "點", lambda m: m["creation"] // 10 + m["create_min"]),
    "news": ("新聞心得", "則", lambda m: m["news"]),
    "social": ("互動", "次", lambda m: m["social"]),
    "language": ("語言練習", "分", lambda m: m["language"]),
    "sleep": ("睡足 7 小時", "天", lambda m: 1 if m["sleep"] >= 7 else 0),
}
GATE_TEMPLATES = [  # original monsters
    {"tid": "procrastinator", "monster": "拖延魔", "lore": "躲在「等一下再做」裡的影子，專吃你的時間。",
     "rank": "D", "metric": "focus", "target": 300, "days": 7},
    {"tid": "blankpage", "monster": "空白頁幽靈", "lore": "只要你不下筆，它就永遠存在。",
     "rank": "C", "metric": "creation", "target": 300, "days": 7},
    {"tid": "golem", "monster": "惰性石像", "lore": "身體越久不動，它就長得越大。",
     "rank": "D", "metric": "exercise", "target": 150, "days": 7},
    {"tid": "fog", "monster": "遺忘之霧", "lore": "讀過卻沒寫下的，都會被它吞掉。",
     "rank": "C", "metric": "knowledge", "target": 2000, "days": 7},
    {"tid": "locust", "monster": "雜訊蝗群", "lore": "資訊太多卻沒有消化，就會被它淹沒。",
     "rank": "E", "metric": "news", "target": 7, "days": 7},
    {"tid": "nightmare", "monster": "失眠夢魘", "lore": "夜越深，它越強。",
     "rank": "D", "metric": "sleep", "target": 5, "days": 7},
    {"tid": "island", "monster": "孤島巨蛇", "lore": "把你圍在自己的世界裡，讓你忘了別人。",
     "rank": "E", "metric": "social", "target": 3, "days": 7},
    {"tid": "mirror", "monster": "迷心鏡", "lore": "不面對自己，就會被鏡中的自己取代。",
     "rank": "E", "metric": "journal", "target": 700, "days": 7},
    {"tid": "tower", "monster": "沉默之塔", "lore": "攀上塔頂，才能用另一種語言說話。",
     "rank": "B", "metric": "language", "target": 300, "days": 14},
]
GATE_REWARD = {"E": (80, 100), "D": (150, 200), "C": (250, 350), "B": (400, 600), "A": (700, 1000), "S": (1200, 2000)}  # xp, gold
QUEST_GOLD, CLEAR_GOLD, LEVEL_GOLD, PENALTY_GOLD, POINTS_PER_LEVEL = 10, 50, 100, 30, 3


# ---------- state ----------

def state() -> dict:
    try:
        d = json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        d = {}
    d.setdefault("allocated", {})
    d.setdefault("job", None)
    d.setdefault("skills", {})
    d.setdefault("purchases", [])
    d.setdefault("inventory", {})
    d.setdefault("used", [])
    d.setdefault("shielded", [])
    d.setdefault("rewards", DEFAULT_REWARDS)
    d.setdefault("gates", [])
    d.setdefault("places", [])
    d.setdefault("geo", {})
    return d


def save(d: dict) -> None:
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------- modifiers used by levelup ----------

def _learned(d: dict, day: str) -> list[dict]:
    return [s for s in SKILLS if d["skills"].get(s["id"], "9999") <= day]


def mods(d: dict, day: str) -> dict:
    """Caps, bonuses, and per-stat multipliers in effect on `day`."""
    out = {"cap_str": 90, "cap_per": 60, "sleep_bonus": 0, "mult": {}, "boost": 1.0}
    for s in _learned(d, day):
        if s["effect"] == "mult":
            out["mult"][s["stat"]] = out["mult"].get(s["stat"], 1.0) + s["value"]
        elif s["effect"] in ("cap_str", "cap_per"):
            out[s["effect"]] = s["value"]
        elif s["effect"] == "sleep_bonus":
            out["sleep_bonus"] += s["value"]
    job = d.get("job")
    if job and job["since"] <= day:
        for st in next(j for j in JOBS if j["id"] == job["id"])["stats"]:
            out["mult"][st] = out["mult"].get(st, 1.0) + JOB_BONUS
    if any(u["item"] == "xp_boost" and u["day"] == day for u in d["used"]):
        out["boost"] = 1.5
    return out


def discount(d: dict) -> float:
    return sum(s["value"] for s in _learned(d, date.today().isoformat()) if s["effect"] == "discount")


def learn(d: dict, points: dict[str, int], today: str) -> list[dict]:
    """Learn every skill whose threshold is met. Returns the newly learned ones."""
    new = []
    for s in SKILLS:
        if s["id"] not in d["skills"] and points.get(s["stat"], 0) >= s["need"]:
            d["skills"][s["id"]] = today
            new.append(s)
    if new:
        save(d)
    return new


def gate_progress(g: dict, metrics: dict[str, dict]) -> int:
    fn = METRICS[g["metric"]][2]
    return sum(fn(m) for day, m in metrics.items() if g["opened"] <= day <= g["deadline"])


def evaluate_gates(d: dict, metrics: dict[str, dict], today: str) -> list[dict]:
    changed = False
    for g in d["gates"]:
        if g["status"] != "open":
            continue
        prog = gate_progress(g, metrics)
        if prog >= g["target"]:
            g.update(status="cleared", cleared=today)
            changed = True
        elif today > g["deadline"]:
            g.update(status="failed")
            changed = True
    if changed:
        save(d)
    return [{**g, "progress": gate_progress(g, metrics), "label": METRICS[g["metric"]][0], "unit": METRICS[g["metric"]][1]}
            for g in d["gates"]]


def use_shields(d: dict, missed: list[str]) -> list[str]:
    """Spend shields on missed days (oldest first). Returns the days now covered."""
    for day in missed:
        if day in d["shielded"]:
            continue
        if d["inventory"].get("shield", 0) <= 0:
            break
        d["inventory"]["shield"] -= 1
        d["shielded"].append(day)
        save(d)
    return d["shielded"]


# ---------- actions ----------

def allocate(stat: str, available: int) -> dict:
    d = state()
    if available <= 0:
        raise ValueError("沒有可分配的能力點")
    d["allocated"][stat] = d["allocated"].get(stat, 0) + 1
    save(d)
    return d


def choose_job(job_id: str, level: int, best_streak: int) -> dict:
    d = state()
    if d.get("job"):
        raise ValueError("已經轉職過了（二轉在 Lv.30 開放）")
    if level < JOB_LEVEL or best_streak < JOB_STREAK:
        raise ValueError(f"轉職條件：Lv.{JOB_LEVEL} 且連續完成每日任務 {JOB_STREAK} 天")
    if job_id not in {j["id"] for j in JOBS}:
        raise ValueError("沒有這個職業")
    d["job"] = {"id": job_id, "since": date.today().isoformat()}
    save(d)
    return d


def items(d: dict) -> list[dict]:
    off = discount(d)
    owned = {p["item"] for p in d["purchases"] if p.get("kind") == "collectible"}
    return [{**i, "price": round(i["price"] * (1 - off)), **({"owned": i["id"] in owned} if i["kind"] == "collectible" else {})}
            for i in SYSTEM_ITEMS + d["rewards"] + COLLECTIBLES]


def buy(item_id: str, gold: int) -> dict:
    d = state()
    item = next((i for i in items(d) if i["id"] == item_id), None)
    if not item:
        raise ValueError("商店沒有這個商品")
    if item.get("owned"):
        raise ValueError("已經收藏了")
    if gold < item["price"]:
        raise ValueError("金幣不足")
    d["purchases"].append({"id": uuid.uuid4().hex[:8], "item": item_id, "name": item["name"], "price": item["price"],
                           "at": datetime.now().isoformat(timespec="seconds"), "kind": item["kind"]})
    if item["kind"] == "consumable":
        d["inventory"][item_id] = d["inventory"].get(item_id, 0) + 1
    save(d)
    return item


def use_item(item_id: str) -> dict:
    d = state()
    if item_id != "xp_boost":
        raise ValueError("這個道具會自動使用")
    if d["inventory"].get(item_id, 0) <= 0:
        raise ValueError("背包裡沒有這個道具")
    today = date.today().isoformat()
    if any(u["item"] == item_id and u["day"] == today for u in d["used"]):
        raise ValueError("今天已經用過了")
    d["inventory"][item_id] -= 1
    d["used"].append({"item": item_id, "day": today})
    save(d)
    return d


def set_rewards(rewards: list[dict]) -> dict:
    d = state()
    clean = []
    for r in rewards[:30]:
        name = str(r.get("name", "")).strip()[:30]
        if name:
            clean.append({"id": r.get("id") or f"r-{uuid.uuid4().hex[:6]}", "name": name,
                          "price": max(10, min(100_000, int(r.get("price") or 100))), "kind": "reward", "desc": "自訂獎勵"})
    d["rewards"] = clean
    save(d)
    return d


def open_gate(tid: str | None = None, custom: dict | None = None) -> dict:
    d = state()
    today = date.today()
    if tid:
        t = next((x for x in GATE_TEMPLATES if x["tid"] == tid), None)
        if not t:
            raise ValueError("沒有這個傳送門")
        if any(g["tid"] == tid and g["status"] == "open" for g in d["gates"]):
            raise ValueError("這個傳送門已經開著了")
        g = {k: t[k] for k in ("tid", "monster", "lore", "rank", "metric", "target", "days")}
    else:
        c = custom or {}
        if c.get("metric") not in METRICS:
            raise ValueError("請選擇攻擊方式")
        rank = c.get("rank") if c.get("rank") in GATE_REWARD else "D"
        g = {"tid": "custom", "monster": str(c.get("monster") or "未知的魔物")[:20], "lore": str(c.get("lore") or "")[:80],
             "rank": rank, "metric": c["metric"], "target": max(1, int(c.get("target") or 1)), "days": max(1, min(60, int(c.get("days") or 7)))}
    xp, gold = GATE_REWARD[g["rank"]]
    g.update(id=uuid.uuid4().hex[:8], opened=today.isoformat(),
             deadline=(today + timedelta(days=g["days"] - 1)).isoformat(), status="open", reward_xp=xp, reward_gold=gold)
    d["gates"].append(g)
    save(d)
    return g


def abandon_gate(gid: str) -> dict:
    d = state()
    for g in d["gates"]:
        if g["id"] == gid and g["status"] == "open":
            g["status"] = "abandoned"
    save(d)
    return d


# ---------- 地圖: places you plan to go and what you'll do there ----------
# Say "下週去京都賞楓" → the AI reads place / action / category / date, OpenStreetMap finds the spot,
# and a pin appears on the map. Completing it earns EXP for the matching stat (旅遊 → 精神).

PLACE_CATEGORIES = {  # category → (stat, xp, gold)
    "旅遊": ("精神", 60, 80), "運動": ("力量", 30, 50), "學習": ("智力", 30, 50), "創作": ("魔力", 30, 50),
    "社交": ("魅力", 30, 50), "工作": ("敏捷", 30, 50), "其他": ("精神", 20, 30),
}

PLACE_PROMPT = """從使用者這句話找出「在哪裡、要做什麼」。不要使用任何工具。
句子：{text}
今天是 {today}。
只輸出一個 ```json 區塊：
{{"query": "可以拿去地圖搜尋的地名（盡量具體，加上城市與國家，例如 清水寺, 京都, 日本）",
  "label": "地圖上顯示的短名稱（例如 清水寺）",
  "action": "要做的事（一句話，例如 賞楓）",
  "category": "旅遊|運動|學習|創作|社交|工作|其他 其中之一",
  "date": "YYYY-MM-DD 或 null（句子有提到時間才填，例如「下週六」換算成日期）"}}"""


def geocode(query: str) -> tuple[float, float, str] | None:
    """OpenStreetMap (Nominatim). curl, not urllib: this machine's Python rejects some certificate chains."""
    import subprocess
    import urllib.parse
    d = state()
    if query in d["geo"]:
        hit = d["geo"][query]
        return (hit[0], hit[1], hit[2]) if hit else None
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": query, "format": "json", "limit": 1, "accept-language": "zh-TW"})
    r = subprocess.run(["curl", "-sf", "-m", "20", "-A", "VaultAgent/0.1 (personal dashboard)", url], capture_output=True)
    try:
        hits = json.loads(r.stdout or b"[]")
    except json.JSONDecodeError:
        hits = []
    out = (float(hits[0]["lat"]), float(hits[0]["lon"]), hits[0].get("display_name", "")) if hits else None
    d["geo"][query] = list(out) if out else None
    save(d)
    return out


async def add_place(text: str) -> dict:
    import agents
    import hardknow  # JSON parser that copes with stray backslashes
    reply, err = "", None
    async for evt in agents.run_agent("claude", PLACE_PROMPT.format(text=text, today=date.today().isoformat()),
                                      model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            reply, err = evt["text"] or reply, evt["error"]
    if not reply:
        raise RuntimeError(err or "AI 沒有回應")
    p = hardknow._parse(reply)
    query = str(p.get("query") or "").strip()
    if not query:
        raise ValueError("看不出是哪個地點，請寫得具體一點")
    import asyncio
    hit = await asyncio.to_thread(geocode, query)
    if not hit:
        # Fall back to the short name before giving up.
        hit = await asyncio.to_thread(geocode, str(p.get("label") or ""))
    if not hit:
        raise ValueError(f"地圖上找不到「{query}」，換個說法試試（例如加上城市）")
    cat = p.get("category") if p.get("category") in PLACE_CATEGORIES else "其他"
    when = p.get("date") if isinstance(p.get("date"), str) and len(p.get("date")) == 10 else None
    d = state()
    place = {"id": uuid.uuid4().hex[:8], "text": text.strip()[:120], "label": str(p.get("label") or query)[:30],
             "query": query, "address": hit[2][:160], "lat": hit[0], "lon": hit[1],
             "action": str(p.get("action") or "")[:60], "category": cat, "date": when,
             "status": "planned", "created": date.today().isoformat()}
    d["places"].append(place)
    save(d)
    return place


def complete_place(pid: str) -> dict:
    d = state()
    for p in d["places"]:
        if p["id"] == pid and p["status"] == "planned":
            p.update(status="done", done=date.today().isoformat())
    save(d)
    return d


def cancel_place(pid: str) -> dict:
    d = state()
    for p in d["places"]:
        if p["id"] == pid and p["status"] == "planned":
            p["status"] = "cancelled"
    save(d)
    return d


def sync_travel_log(travel: dict[str, list[str]]) -> int:
    """Pin the places written in daily-note 「旅遊」 lines as visited (first segment before ：is the place)."""
    import re
    d = state()
    known = {(p.get("source_day"), p.get("source_line")) for p in d["places"]}
    added = 0
    for day, lines in travel.items():
        for line in lines:
            if (day, line) in known:
                continue
            name = re.split(r"[:：,，、]", line, maxsplit=1)[0].strip()
            if not name:
                continue
            hit = geocode(name)
            if not hit:
                continue
            d = state()
            d["places"].append({"id": uuid.uuid4().hex[:8], "text": line[:120], "label": name[:30], "query": name,
                                "address": hit[2][:160], "lat": hit[0], "lon": hit[1], "action": line[len(name):].lstrip("：: ")[:60],
                                "category": "旅遊", "date": day, "status": "done", "done": day, "created": day,
                                "source_day": day, "source_line": line, "logged": True})
            save(d)
            added += 1
    return added


def place_rewards(d: dict) -> list[dict]:
    """XP and gold from places completed on the map (logged travel already counts through the daily note)."""
    out = []
    for p in d["places"]:
        if p["status"] == "done" and not p.get("logged"):
            stat, xp, gold = PLACE_CATEGORIES.get(p["category"], PLACE_CATEGORIES["其他"])
            out.append({"day": p.get("done") or p["created"], "stat": stat, "xp": xp, "gold": gold, "label": p["label"]})
    return out
