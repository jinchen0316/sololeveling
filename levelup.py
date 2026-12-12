"""升級系統: a game layer over the second brain. First draft of the rules — meant to be tuned.

Eight stats, each fed by something the user writes themselves (nothing the AI writes counts):

  力量 STR  training        「- 運動：深蹲 5x5、跑步 30 分」 in the daily note
  敏捷 AGI  time            「- 專注：寫報告 90 分」 deep-work / focused blocks
  體力 VIT  food & sleep    「- 睡眠：7.5 小時」「- 飲食：…」「- 體重：72.5」
  智力 INT  writing         characters written in the user's own knowledge folders and the diary, plus chess games (副本),
                            finished books and knowledge-map topics marked 懂了 (rewards.py)
  精神 MEN  travel          「- 旅遊：京都：清水寺」 lines, plus places completed on the 副本 map
  感知 PER  news intake     「- 新聞：來源：自己的一句心得」 one line per item read
  魔力 MAG  creation        writing in the 創作/ folder, or 「- 創作：畫圖 60 分」
  魅力 CHA  people          「- 互動：和誰做了什麼」「- 語言：英文 30 分」

Each stat has a daily cap so no single habit carries the whole game. Clearing every daily quest gives
a bonus to the overall level (not to a stat) and builds the streak.
"""

import hashlib
import json
import re
import subprocess
from datetime import date, datetime, timedelta
from pathlib import Path

import server as vault

FILE = Path(__file__).parent / "data" / "levelup.json"
JOURNAL = ["Daily"]
CREATION = ["創作"]
KNOWLEDGE = ["00-Inbox", "10-Projects", "20-Areas", "30-Resources", "MOC", "卡片盒"]
NOT_MINE = ["10-Projects/Vault Agent 改進清單.md"]  # AI keeps this list up to date too

STATS = [  # code, name, what feeds it
    ("STR", "力量", "鍛鍊：每日筆記的「運動」"),
    ("AGI", "敏捷", "時間：「專注」的分鐘數"),
    ("VIT", "體力", "飲食與睡眠：「睡眠」「飲食」「體重」"),
    ("INT", "智力", "寫作：知識筆記與日記寫的字"),
    ("MEN", "精神", "旅遊：「旅遊」紀錄與地圖上完成的地點"),
    ("PER", "感知", "新聞：「新聞」心得，一則一行"),
    ("MAG", "魔力", "創作：「創作」資料夾的字，或「創作」分鐘數"),
    ("CHA", "魅力", "與人互動：「互動」與「語言」"),
]
NAMES = [n for _, n, _ in STATS]
LOG_KINDS = ["運動", "專注", "睡眠", "飲食", "體重", "旅遊", "新聞", "創作", "互動", "語言"]
LOG_LINE = re.compile(r"^\s*[-*]?\s*(" + "|".join(LOG_KINDS) + r")\s*[:：](.*)$", re.M)
AI_SECTIONS = ("今日簡報",)  # sections the briefing writes into daily notes; not the user's words
DAILY_CLEAR_XP = 100
RANKS = [(1, "E"), (10, "D"), (20, "C"), (35, "B"), (50, "A"), (70, "S")]


# ---------- storage ----------

def _load() -> dict:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        # The system awakens now: writing before this moment doesn't count.
        d = {"started": date.today().isoformat(), "since": datetime.now().isoformat(timespec="seconds"), "events": []}
        _save(d)
        return d


def _save(d: dict) -> None:
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def award(kind: str, key: str, title: str = "") -> None:
    """Kept for old call sites (硬知識, Wiki, roadmap). Those actions no longer earn XP."""
    return None


# ---------- the user's own writing, from git ----------

def _added_chars(diff: str) -> int:
    n = 0
    in_front = skip = False
    for line in diff.splitlines():
        if line.startswith("+++") or not line.startswith("+"):
            continue
        text = line[1:].strip()
        if text == "---":  # frontmatter fences don't count
            in_front = not in_front
            continue
        if text.startswith("## "):  # skip the sections the AI writes (e.g. the daily briefing)
            skip = any(s in text for s in AI_SECTIONS)
        if in_front or skip or not text or LOG_LINE.match(text):
            continue
        text = re.sub(r"^[#>\-*\d.\s\[\]x]+", "", text)  # list / heading markup
        text = re.sub(r"\[\[([^\]|]+)(\|[^\]]+)?\]\]", r"\1", text)
        n += len(re.sub(r"\s+", "", text))
    return n


AI_COMMIT = re.compile(r"^agent: (?!.*保存手動修改)|Co-Authored-By: Claude", re.M)


def _git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=vault.VAULT, capture_output=True, text=True,
                          encoding="utf-8", errors="replace").stdout


def writing_by_day(since: str, folders: list[str]) -> dict[str, int]:
    """Characters the user wrote per day in `folders` since `since` (ISO datetime). AI commits are skipped."""
    paths = [p for p in folders if (vault.VAULT / p).exists()]
    if not paths:
        return {}
    paths += [f":!{p}" for p in NOT_MINE]
    out: dict[str, int] = {}
    try:
        log = _git("log", f"--since={since}", "-p", "--no-renames", "--format=@@DAY %ad%n%B@@ENDMSG", "--date=short", "--", *paths)
        for chunk in log.split("@@DAY ")[1:]:
            day, _, rest = chunk.partition("\n")
            msg, _, diff = rest.partition("@@ENDMSG")
            if not AI_COMMIT.search(msg):
                out[day.strip()] = out.get(day.strip(), 0) + _added_chars(diff)
        # Work not committed yet counts for today.
        extra = _added_chars(_git("diff", "HEAD", "--no-renames", "--", *paths))
        for rel in _git("ls-files", "--others", "--exclude-standard", "--", *paths).splitlines():
            if rel.endswith(".md"):
                try:
                    extra += _added_chars("\n".join("+" + l for l in (vault.VAULT / rel).read_text(encoding="utf-8").splitlines()))
                except OSError:
                    pass
        if extra:
            today = date.today().isoformat()
            out[today] = out.get(today, 0) + extra
    except OSError:
        pass
    return {k: v for k, v in out.items() if k >= since[:10]}


# ---------- daily-note log lines ----------

def _minutes(text: str) -> int:
    """「跑步 30 分」「重訓 1 小時」「游泳 1.5h」「騎車 1h20m」→ minutes."""
    total = 0.0
    for num, unit in re.findall(r"(\d+(?:\.\d+)?)\s*(小時|hr|h|分鐘|分|min|m)(?![a-z])", text, re.I):
        total += float(num) * (60 if unit.lower() in ("小時", "hr", "h") else 1)
    return int(total)


def _hours(text: str) -> float:
    m = _minutes(text)
    if m:
        return m / 60
    n = re.search(r"\d+(?:\.\d+)?", text)
    return float(n.group()) if n else 0.0


def logs_by_day(since: str) -> dict[str, dict[str, list[str]]]:
    out: dict[str, dict[str, list[str]]] = {}
    folder = vault.VAULT / "Daily"
    for p in folder.glob("*.md") if folder.exists() else []:
        day = p.stem[:10]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) or day < since:
            continue
        try:
            text = p.read_text(encoding="utf-8")
        except OSError:
            continue
        for kind, rest in LOG_LINE.findall(text):
            if rest.strip():
                out.setdefault(day, {}).setdefault(kind, []).append(rest.strip())
    return out


def day_metrics(logs: dict[str, list[str]], chars: dict[str, int]) -> dict:
    import vit  # shared exercise parser: strength sets count too (~3 min a set)
    ex = [e for line in logs.get("運動", []) for e in vit.parse_exercises(line)]
    sleep = max((_hours(s) for s in logs.get("睡眠", [])), default=0.0)
    return {
        "exercise": sum(e["minutes"] for e in ex),
        "focus": sum(_minutes(x) for x in logs.get("專注", [])),
        "sleep": round(sleep, 1),
        "meals": len(logs.get("飲食", [])),
        "weighed": bool(logs.get("體重")),
        "news": sum(1 for x in logs.get("新聞", []) if len(re.sub(r"\s", "", x)) >= 12),
        "create_min": sum(_minutes(x) for x in logs.get("創作", [])),
        "social": len(logs.get("互動", [])),
        "language": sum(_minutes(x) for x in logs.get("語言", [])),
        "travel": len(logs.get("旅遊", [])),
        "journal": chars.get("journal", 0), "knowledge": chars.get("knowledge", 0), "creation": chars.get("creation", 0),
    }


def day_xp(m: dict, mod: dict | None = None) -> dict[str, int]:
    """EXP per stat for one day. `mod` (from game.mods) applies skills, job, and potions in effect that day."""
    mod = mod or {"cap_str": 90, "cap_per": 60, "sleep_bonus": 0, "mult": {}, "boost": 1.0}
    sleep_xp = (40 + mod["sleep_bonus"]) if 7 <= m["sleep"] <= 9.5 else 20 if 6 <= m["sleep"] < 7 else 0
    base = {
        "力量": min(m["exercise"], mod["cap_str"]),
        "敏捷": min(m["focus"] // 2, 120),
        "體力": sleep_xp + min(m["meals"] * 10, 30) + (5 if m["weighed"] else 0),
        "智力": min(m["knowledge"] // 10, 200) + min(m["journal"] // 10, 100),
        "精神": min(m["travel"] * 30, 90),
        "感知": min(m["news"] * 15, mod["cap_per"]),
        "魔力": min(m["creation"] // 10 + m["create_min"], 200),
        "魅力": min(m["social"] * 15 + m["language"] + m.get("quiz_xp", 0), 120),
    }
    return {k: int(v * mod["mult"].get(k, 1.0) * mod["boost"]) for k, v in base.items()}


# ---------- quests ----------

QUESTS = {  # id → stat, title, goal, unit, metric(m) → progress
    "journal": ("智力", "寫日記 100 字", 100, "字", lambda m: m["journal"]),
    "exercise": ("力量", "運動 30 分鐘", 30, "分", lambda m: m["exercise"]),
    "knowledge": ("智力", "在知識筆記寫 300 字", 300, "字", lambda m: m["knowledge"]),
    "focus": ("敏捷", "專注 60 分鐘", 60, "分", lambda m: m["focus"]),
    "news": ("感知", "寫 2 則新聞心得", 2, "則", lambda m: m["news"]),
    "create": ("魔力", "創作 30 分鐘（或在 創作/ 寫 300 字）", 30, "分", lambda m: m["create_min"] + m["creation"] // 10),
    "people": ("魅力", "和人互動 1 次、練語言 20 分或做 1 份語言測驗", 1, "次", lambda m: m["social"] + m["language"] // 20 + (1 if m.get("quiz_xp") else 0)),
    "sleep": ("體力", "睡滿 7 小時", 7, "小時", lambda m: m["sleep"]),
}
FIXED = ["journal", "exercise"]
ROTATING = ["knowledge", "focus", "news", "create", "people", "sleep"]


def quests_for(day: str) -> list[str]:
    """Journal and exercise every day, plus one more picked from the date."""
    return FIXED + [ROTATING[int(hashlib.sha256(day.encode()).hexdigest(), 16) % len(ROTATING)]]


def _cleared(day: str, m: dict) -> bool:
    return all(QUESTS[q][4](m) >= QUESTS[q][2] for q in quests_for(day))


def daily_note_path(day: str | None = None) -> str:
    return f"Daily/{day or date.today().isoformat()}.md"


def ensure_daily_log() -> str:
    """Open today's note for logging: a 日記 section plus every log line that isn't there yet."""
    rel = daily_note_path()
    p = vault.VAULT / rel
    if not p.exists():
        vault.create_note(rel, f"# {date.today().isoformat()}\n\n## 日記\n\n\n## 紀錄\n" + "".join(f"- {k}：\n" for k in LOG_KINDS),
                          tags=["daily"], note_type="daily")
        return rel
    text = p.read_text(encoding="utf-8")
    have = {k for k in LOG_KINDS if re.search(rf"^\s*[-*]?\s*{k}\s*[:：]", text, re.M)}
    missing = [k for k in LOG_KINDS if k not in have]
    if "## 日記" not in text:
        text = text.rstrip() + "\n\n## 日記\n\n"
    if missing:
        lines = "".join(f"- {k}：\n" for k in missing)
        text = text.replace("## 紀錄\n", "## 紀錄\n" + lines, 1) if "## 紀錄" in text else text.rstrip() + "\n\n## 紀錄\n" + lines
    p.write_text(text, encoding="utf-8")
    return rel


def add_log(kind: str, text: str) -> dict:
    """Quick log from the dashboard (the user's own words): fills today's empty 「- 運動：」 line, or adds one."""
    if kind not in LOG_KINDS:
        raise ValueError("未知的紀錄類別")
    text = " ".join(text.split())
    if not text:
        raise ValueError("請輸入內容")
    rel = ensure_daily_log()
    p = vault.VAULT / rel
    lines = p.read_text(encoding="utf-8").split("\n")
    pat = re.compile(rf"^\s*[-*]?\s*{kind}\s*[:：]\s*(.*)$")
    idx = [i for i, l in enumerate(lines) if pat.match(l)]
    empty = next((i for i in idx if not pat.match(lines[i]).group(1).strip()), None)
    if empty is not None:
        lines[empty] = f"- {kind}：{text}"
    elif idx:
        lines.insert(idx[-1] + 1, f"- {kind}：{text}")
    else:
        lines.append(f"- {kind}：{text}")
    p.write_text("\n".join(lines), encoding="utf-8")
    return today_logs()


def today_logs() -> dict:
    rel = daily_note_path()
    p = vault.VAULT / rel
    text = p.read_text(encoding="utf-8") if p.exists() else ""
    return {"path": rel, "kinds": LOG_KINDS,
            "lines": [{"kind": m.group(1), "text": m.group(2).strip()} for m in LOG_LINE.finditer(text) if m.group(2).strip()]}


# ---------- levels ----------

def xp_for(level: int) -> int:
    """Total XP needed to reach `level` (level 1 = 0)."""
    return int(60 * (level - 1) ** 1.6)


def level_of(xp: int) -> int:
    lv = 1
    while xp_for(lv + 1) <= xp:
        lv += 1
    return lv


def rank_of(level: int) -> str:
    return [r for lv, r in RANKS if level >= lv][-1]


TITLES = [  # (id, name, description, test)
    ("first_word", "執筆者", "第一次寫下自己的想法", lambda c: c["chars"] > 0),
    ("diary7", "記錄者", "累積 7 天寫日記", lambda c: c["journal_days"] >= 7),
    ("first_move", "起身", "第一次記下運動", lambda c: c["exercise"] > 0),
    ("move3000", "鋼鐵之軀", "累積運動 3,000 分鐘", lambda c: c["exercise"] >= 3000),
    ("focus1000", "時間掌控者", "累積專注 1,000 分鐘", lambda c: c["focus"] >= 1000),
    ("news50", "千里眼", "累積 50 則新聞心得", lambda c: c["news"] >= 50),
    ("create", "創造者", "累積創作 1,000 點", lambda c: c["create"] >= 1000),
    ("people30", "交際家", "累積 30 次互動", lambda c: c["social"] >= 30),
    ("streak7", "七日之誓", "連續 7 天完成每日任務", lambda c: c["best_streak"] >= 7),
    ("streak30", "鋼鐵意志", "連續 30 天完成每日任務", lambda c: c["best_streak"] >= 30),
    ("all50", "全能", "八項屬性都達到 50", lambda c: c["min_points"] >= 50),
    ("rankC", "C 級", "等級達到 20", lambda c: c["level"] >= 20),
    ("rankA", "A 級", "等級達到 50", lambda c: c["level"] >= 50),
]


def view() -> dict:
    import game  # the world rules (gold, skills, job, gates) live there

    d = _load()
    g = game.state()
    started, since = d["started"], d.get("since") or d["started"]
    today = date.today()
    ds = today.isoformat()
    chars = {
        "journal": writing_by_day(since, JOURNAL),
        "knowledge": writing_by_day(since, KNOWLEDGE),
        "creation": writing_by_day(since, CREATION),
    }
    logs = logs_by_day(started)
    import lang  # quizzes in the 語言 area also train 魅力
    quiz_xp = lang.xp_by_day()

    stat_xp = {n: 0 for n in NAMES}
    metrics: dict[str, dict] = {}
    clears, missed = [], []
    gold_log: list[dict] = []
    earned = 0
    day = date.fromisoformat(started)
    while day <= today:
        x = day.isoformat()
        m = day_metrics(logs.get(x, {}), {k: v.get(x, 0) for k, v in chars.items()})
        m["quiz_xp"] = quiz_xp.get(x, 0)
        metrics[x] = m
        for k, v in day_xp(m, game.mods(g, x)).items():
            stat_xp[k] += v
        done = sum(1 for q in quests_for(x) if QUESTS[q][4](m) >= QUESTS[q][2])
        earned += done * game.QUEST_GOLD
        if _cleared(x, m):
            clears.append(x)
            earned += game.CLEAR_GOLD
        elif x not in (started, ds):  # the awakening day and today don't count as missed
            missed.append(x)
        day += timedelta(days=1)

    shielded = set(game.use_shields(g, missed))
    penalties = [x for x in missed if x not in shielded]
    # Streak: cleared or shielded days in a row, ending today (or yesterday while today is still open).
    covered = set(clears) | shielded
    streak, best, run = 0, 0, 0
    day = date.fromisoformat(started)
    while day <= today:
        x = day.isoformat()
        if x in covered:
            run += 1
            best = max(best, run)
        elif x != ds:
            run = 0
        day += timedelta(days=1)
    streak = run

    gates = game.evaluate_gates(g, metrics, ds)
    import chess_arena  # chess games in the 副本 area train 智力
    import rewards  # finished books and topics marked 懂了 also train 智力
    activity = rewards.activity_rewards()
    places = game.place_rewards(g) + chess_arena.rewards() + activity
    for r in places:
        stat_xp[r["stat"]] += int(r["xp"] * game.mods(g, r["day"])["mult"].get(r["stat"], 1.0))
    gate_xp = sum(x["reward_xp"] for x in gates if x["status"] == "cleared")
    bonus = len(clears) * DAILY_CLEAR_XP + streak * 10 + gate_xp
    total = sum(stat_xp.values()) + bonus
    level = level_of(total)

    allocated = g["allocated"]
    points = {n: 10 + stat_xp[n] // 50 + allocated.get(n, 0) for n in NAMES}
    new_skills = game.learn(g, points, ds)
    spare_points = game.POINTS_PER_LEVEL * (level - 1) - sum(allocated.values())

    earned += game.LEVEL_GOLD * (level - 1) + sum(x["reward_gold"] for x in gates if x["status"] == "cleared")
    earned += sum(r["gold"] for r in places)
    spent = sum(p["price"] for p in g["purchases"])
    penalty = game.PENALTY_GOLD * len(penalties)
    gold = max(0, earned - spent - penalty)

    mt = metrics[ds]
    quests = []
    for q in quests_for(ds):
        stat, title, goal, unit, fn = QUESTS[q]
        prog = fn(mt)
        quests.append({"id": q, "stat": stat, "title": title, "goal": goal, "unit": unit, "progress": prog, "done": prog >= goal})

    today_xp = day_xp(mt, game.mods(g, ds))
    stats = [{"code": c, "name": n, "source": s, "xp": stat_xp[n], "points": points[n], "allocated": allocated.get(n, 0),
              "today": today_xp[n]} for c, n, s in STATS]
    sums = {k: sum(m[k] for m in metrics.values()) for k in ("exercise", "focus", "news", "social")}
    counts = {"chars": sum(sum(v.values()) for v in chars.values()), "journal_days": sum(1 for m in metrics.values() if m["journal"] >= 50),
              "create": sum(m["create_min"] + m["creation"] // 10 for m in metrics.values()),
              "best_streak": best, "level": level, "min_points": min(points.values()), **sums}
    titles = [{"id": i, "name": n, "description": desc, "earned": bool(t(counts))} for i, n, desc, t in TITLES]

    job = next((j for j in game.JOBS if g.get("job") and j["id"] == g["job"]["id"]), None)
    log = ([{"title": f"{x} 每日任務完成", "stat": "總等級", "xp": DAILY_CLEAR_XP, "at": f"{x}T23:59:00"} for x in clears]
           + [{"title": f"擊破 {x['monster']}", "stat": "傳送門", "xp": x["reward_xp"], "at": f"{x['cleared']}T23:58:00"}
              for x in gates if x["status"] == "cleared"]
           + [{"title": f"{x} 未完成每日任務：懲罰 −{game.PENALTY_GOLD} 金幣", "stat": "懲罰", "xp": 0, "at": f"{x}T23:57:00"}
              for x in penalties]
           + [{"title": r["label"], "stat": r["stat"], "xp": r["xp"], "at": f"{r['day']}T12:00:00"} for r in activity])
    log.sort(key=lambda e: e["at"], reverse=True)
    recent_days = [(today - timedelta(days=i)).isoformat() for i in range(27, -1, -1)]
    return {
        "started": started, "level": level, "rank": rank_of(level), "xp": total,
        "level_floor": xp_for(level), "level_next": xp_for(level + 1),
        "stats": stats, "quests": quests, "cleared_today": all(q["done"] for q in quests),
        "streak": streak, "best_streak": best,
        "calendar": [{"day": x, "cleared": x in clears, "shielded": x in shielded, "penalty": x in penalties,
                      "chars": sum(c.get(x, 0) for c in chars.values()),
                      "minutes": metrics.get(x, {}).get("exercise", 0), "before_start": x < started} for x in recent_days],
        "titles": titles, "log": log[:15], "writing_today": mt["journal"] + mt["knowledge"] + mt["creation"],
        "exercise_today": {"minutes": mt["exercise"], "items": logs.get(ds, {}).get("運動", [])},
        "today": mt, "daily_note": daily_note_path(), "log_kinds": LOG_KINDS,
        # world
        "gold": gold, "gold_detail": {"earned": earned, "spent": spent, "penalty": penalty},
        "spare_points": spare_points, "job": job, "boost_today": game.mods(g, ds)["boost"] > 1,
        "new_skills": [s["name"] for s in new_skills], "gates": gates, "metrics": metrics,
        "reward_rules": rewards.rules(),
    }
