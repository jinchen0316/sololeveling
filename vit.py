"""體質 (VIT): training, recovery, nutrition, and body metrics — read from the user's daily notes.

The user logs in Daily/YYYY-MM-DD.md, one line each (several lines per kind are fine):
  - 運動：深蹲 5x5 80kg、臥推 3x8、跑步 30 分
  - 飲食：早餐 燕麥一碗、雞蛋 2 顆
  - 體重：72.5
  - 睡眠：7.5 小時

Exercises map to muscle groups through a small dictionary, so the body view and recovery status need
no AI. Food lines are estimated by AI on request and cached per line. Targets come from a profile the
user fills in (Mifflin–St Jeor for energy). General guidance, not medical advice.
"""

import json
import re
from datetime import date, timedelta
from pathlib import Path

import agents
import server as vault

DATA = Path(__file__).parent / "data"
PROFILE_FILE = DATA / "vit_profile.json"
FOOD_FILE = DATA / "vit_food.json"

GROUPS = {  # id → (中文, which side of the body it shows on)
    "chest": ("胸", "front"), "shoulders": ("肩", "both"), "biceps": ("二頭", "front"), "triceps": ("三頭", "back"),
    "forearms": ("前臂", "front"), "core": ("核心", "front"), "traps": ("斜方", "back"), "lats": ("背闊", "back"),
    "lower_back": ("下背", "back"), "glutes": ("臀", "back"), "quads": ("股四頭", "front"),
    "hamstrings": ("腿後", "back"), "calves": ("小腿", "back"), "adductors": ("內收", "both"),
}
# name fragments (Chinese or English) → muscle weights. Longer keys are matched first.
EXERCISES = {
    "羅馬尼亞硬舉": {"hamstrings": 1, "glutes": 0.7, "lower_back": 0.5}, "rdl": {"hamstrings": 1, "glutes": 0.7, "lower_back": 0.5},
    "硬舉": {"hamstrings": 1, "glutes": 1, "lower_back": 1, "traps": 0.5, "forearms": 0.4, "lats": 0.3},
    "deadlift": {"hamstrings": 1, "glutes": 1, "lower_back": 1, "traps": 0.5, "forearms": 0.4, "lats": 0.3},
    "相撲硬舉": {"adductors": 1, "glutes": 0.8, "hamstrings": 0.6, "quads": 0.4, "lower_back": 0.5},
    "sumo": {"adductors": 1, "glutes": 0.8, "hamstrings": 0.6, "quads": 0.4, "lower_back": 0.5},
    "內收": {"adductors": 1}, "adductor": {"adductors": 1}, "哥本哈根": {"adductors": 1, "core": 0.5},
    "前蹲": {"quads": 1, "glutes": 0.6, "core": 0.4}, "深蹲": {"quads": 1, "glutes": 0.8, "hamstrings": 0.4, "lower_back": 0.3, "adductors": 0.3},
    "squat": {"quads": 1, "glutes": 0.8, "hamstrings": 0.4, "lower_back": 0.3, "adductors": 0.3},
    "腿推": {"quads": 1, "glutes": 0.5}, "leg press": {"quads": 1, "glutes": 0.5},
    "弓箭步": {"quads": 1, "glutes": 0.8, "hamstrings": 0.3}, "lunge": {"quads": 1, "glutes": 0.8, "hamstrings": 0.3},
    "保加利亞": {"quads": 1, "glutes": 0.8}, "臀推": {"glutes": 1, "hamstrings": 0.4}, "hip thrust": {"glutes": 1, "hamstrings": 0.4},
    "腿彎舉": {"hamstrings": 1}, "leg curl": {"hamstrings": 1}, "腿伸展": {"quads": 1}, "leg extension": {"quads": 1},
    "提踵": {"calves": 1}, "calf": {"calves": 1},
    "上斜臥推": {"chest": 1, "shoulders": 0.6, "triceps": 0.5}, "臥推": {"chest": 1, "shoulders": 0.5, "triceps": 0.6},
    "bench": {"chest": 1, "shoulders": 0.5, "triceps": 0.6}, "飛鳥": {"chest": 1, "shoulders": 0.2}, "夾胸": {"chest": 1},
    "伏地挺身": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3}, "push-up": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3},
    "pushup": {"chest": 1, "triceps": 0.5, "shoulders": 0.4, "core": 0.3}, "雙槓": {"chest": 0.7, "triceps": 1, "shoulders": 0.4},
    "dip": {"chest": 0.7, "triceps": 1, "shoulders": 0.4},
    "引體向上": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3}, "pull-up": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3},
    "pullup": {"lats": 1, "biceps": 0.6, "forearms": 0.4, "traps": 0.3}, "下拉": {"lats": 1, "biceps": 0.4},
    "pulldown": {"lats": 1, "biceps": 0.4}, "划船": {"lats": 1, "traps": 0.6, "biceps": 0.4, "shoulders": 0.3},
    "row": {"lats": 1, "traps": 0.6, "biceps": 0.4, "shoulders": 0.3},
    "肩推": {"shoulders": 1, "triceps": 0.5, "traps": 0.3}, "推舉": {"shoulders": 1, "triceps": 0.5, "traps": 0.3},
    "overhead press": {"shoulders": 1, "triceps": 0.5, "traps": 0.3}, "側平舉": {"shoulders": 1}, "lateral raise": {"shoulders": 1},
    "面拉": {"shoulders": 0.8, "traps": 0.6}, "face pull": {"shoulders": 0.8, "traps": 0.6}, "聳肩": {"traps": 1}, "shrug": {"traps": 1},
    "彎舉": {"biceps": 1, "forearms": 0.4}, "curl": {"biceps": 1, "forearms": 0.4},
    "三頭": {"triceps": 1}, "下壓": {"triceps": 1}, "triceps": {"triceps": 1}, "握力": {"forearms": 1},
    "棒式": {"core": 1}, "plank": {"core": 1}, "捲腹": {"core": 1}, "仰臥起坐": {"core": 1}, "crunch": {"core": 1}, "舉腿": {"core": 1},
    "跑步": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2}, "慢跑": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2},
    "run": {"quads": 0.3, "calves": 0.4, "hamstrings": 0.2}, "騎車": {"quads": 0.4, "calves": 0.2}, "單車": {"quads": 0.4, "calves": 0.2},
    "飛輪": {"quads": 0.4, "calves": 0.2}, "游泳": {"lats": 0.4, "shoulders": 0.4, "core": 0.2},
    "跳繩": {"calves": 0.5}, "爬山": {"quads": 0.5, "glutes": 0.4, "calves": 0.4}, "健行": {"quads": 0.5, "glutes": 0.4, "calves": 0.4},
    "爬樓梯": {"quads": 0.5, "glutes": 0.5, "calves": 0.4}, "瑜伽": {"core": 0.3}, "皮拉提斯": {"core": 0.6},
}
CARDIO = ("跑", "run", "騎", "車", "游泳", "跳繩", "爬", "健行", "走路", "散步", "有氧", "飛輪", "划船機", "橢圓")
LINE = re.compile(r"^\s*[-*]?\s*(運動|飲食|體重|睡眠)\s*[:：](.*)$", re.M)


# ---------- daily notes ----------

def _days(since: date) -> dict[str, dict[str, list[str]]]:
    out: dict[str, dict[str, list[str]]] = {}
    folder = vault.VAULT / "Daily"
    for p in folder.glob("*.md") if folder.exists() else []:
        day = p.stem[:10]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day) or day < since.isoformat():
            continue
        try:
            text = p.read_text(encoding="utf-8")
        except OSError:
            continue
        for kind, rest in LINE.findall(text):
            if rest.strip():
                out.setdefault(day, {}).setdefault(kind, []).append(rest.strip())
    return out


def _sets(text: str) -> int:
    m = re.search(r"(\d+)\s*[x×*]\s*(\d+)", text)
    if m:
        return int(m.group(1))
    m = re.search(r"(\d+)\s*組", text)
    return int(m.group(1)) if m else 3


def _minutes(text: str) -> int:
    total = 0.0
    for num, unit in re.findall(r"(\d+(?:\.\d+)?)\s*(小時|hr|h|分鐘|分|min|m)(?![a-z])", text, re.I):
        total += float(num) * (60 if unit.lower() in ("小時", "hr", "h") else 1)
    return int(total)


def parse_exercises(line: str) -> list[dict]:
    """「深蹲 5x5 80kg、臥推 3x8、跑步 30 分」→ one entry per exercise with its muscles and load."""
    items = []
    for part in re.split(r"[、，,;；/]+", line):
        part = part.strip()
        if not part:
            continue
        low = part.lower()
        key = next((k for k in sorted(EXERCISES, key=len, reverse=True) if k in low), None)
        mins = _minutes(part)
        cardio = any(c in low for c in CARDIO) and not re.search(r"\d+\s*[x×*]\s*\d+", part)
        sets = 0 if cardio else _sets(part)
        load = (mins / 10) if cardio else sets  # ~10 min of cardio ≈ one hard set for the legs it uses
        items.append({"text": part, "match": key, "cardio": cardio, "minutes": mins or (sets * 3 if sets else 0),
                      "sets": sets, "muscles": {g: round(w * load, 2) for g, w in (EXERCISES.get(key) or {}).items()}})
    return items


def _num(text: str) -> float | None:
    m = re.search(r"\d+(?:\.\d+)?", text)
    return float(m.group()) if m else None


# ---------- profile & targets ----------

DEFAULT_PROFILE = {"sex": "male", "age": 30, "height": 175, "weight": 70, "activity": 1.55, "goal": "maintain"}
ACTIVITY = [(1.2, "久坐，幾乎不運動"), (1.375, "每週運動 1–3 天"), (1.55, "每週運動 3–5 天"), (1.725, "每週運動 6–7 天"), (1.9, "體力勞動或一天兩練")]
GOALS = {"cut": ("減脂", 0.85, 2.0), "maintain": ("維持", 1.0, 1.6), "bulk": ("增肌", 1.1, 1.8)}  # kcal factor, protein g/kg


def profile() -> dict:
    try:
        return {**DEFAULT_PROFILE, **json.loads(PROFILE_FILE.read_text(encoding="utf-8")), "saved": True}
    except (FileNotFoundError, json.JSONDecodeError):
        return {**DEFAULT_PROFILE, "saved": False}


def save_profile(p: dict) -> dict:
    clean = {
        "sex": "female" if p.get("sex") == "female" else "male",
        "age": max(12, min(100, int(p.get("age") or 30))),
        "height": max(120.0, min(230.0, float(p.get("height") or 175))),
        "weight": max(30.0, min(250.0, float(p.get("weight") or 70))),
        "activity": min((a for a, _ in ACTIVITY), key=lambda a: abs(a - float(p.get("activity") or 1.55))),
        "goal": p.get("goal") if p.get("goal") in GOALS else "maintain",
    }
    DATA.mkdir(exist_ok=True)
    PROFILE_FILE.write_text(json.dumps(clean, ensure_ascii=False, indent=1), encoding="utf-8")
    return profile()


def targets(prof: dict, weight: float, exercise_minutes: int) -> dict:
    bmr = 10 * weight + 6.25 * prof["height"] - 5 * prof["age"] + (5 if prof["sex"] == "male" else -161)
    tdee = bmr * prof["activity"]
    label, factor, protein_per_kg = GOALS[prof["goal"]]
    kcal = tdee * factor
    protein = protein_per_kg * weight
    fat = kcal * 0.25 / 9
    carbs = max(0.0, (kcal - protein * 4 - fat * 9) / 4)
    return {"bmr": round(bmr), "tdee": round(tdee), "goal": label, "kcal": round(kcal),
            "protein": round(protein), "carbs": round(carbs), "fat": round(fat),
            "fiber": round(kcal / 1000 * 14), "water": round(weight * 35 + exercise_minutes * 10),
            "sodium_max": 2300}


# ---------- food estimates (AI, cached per line) ----------

def _food_cache() -> dict:
    try:
        return json.loads(FOOD_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


NUTRIENTS = ("kcal", "protein", "carbs", "fat", "fiber", "sodium")

FOOD_PROMPT = """估算以下每一行飲食紀錄的營養（台灣常見份量；沒寫份量就用一般一人份）。不要使用任何工具。
每行回傳：kcal（大卡）、protein、carbs、fat、fiber（公克）、sodium（毫克），以及 note：一句話說明你怎麼估（例如「白飯一碗約 200g」）。
最後只輸出一個 ```json 區塊：{{"items": [{{"line": "照抄原文", "kcal": 0, "protein": 0, "carbs": 0, "fat": 0, "fiber": 0, "sodium": 0, "note": ""}}]}}

{lines}"""


async def estimate_food(lines: list[str], on_spawn=None) -> dict:
    cache = _food_cache()
    todo = [l for l in dict.fromkeys(lines) if l not in cache]
    if todo:
        text, err = "", None
        async for evt in agents.run_agent("claude", FOOD_PROMPT.format(lines="\n".join(f"- {l}" for l in todo)),
                                          model="sonnet", readonly=True, on_spawn=on_spawn):
            if evt["type"] == "_finished":
                text, err = evt["text"] or text, evt["error"]
        if not text:
            raise RuntimeError(err or "AI 沒有回應")
        import hardknow
        for it in hardknow._parse(text).get("items") or []:
            line = str(it.get("line", "")).strip()
            if line in todo:
                cache[line] = {k: float(it.get(k) or 0) for k in NUTRIENTS} | {"note": str(it.get("note", ""))}
        DATA.mkdir(exist_ok=True)
        FOOD_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    return {l: cache.get(l) for l in lines}


# ---------- the view ----------

def view() -> dict:
    today = date.today()
    days = _days(today - timedelta(days=60))
    prof = profile()

    # Training: per muscle group, the 7-day load and the last day it was worked.
    load7 = {g: 0.0 for g in GROUPS}
    last: dict[str, str] = {}
    sessions = []
    for day in sorted(days):
        ex = [e for line in days[day].get("運動", []) for e in parse_exercises(line)]
        if not ex:
            continue
        sessions.append({"day": day, "items": ex, "minutes": sum(e["minutes"] for e in ex)})
        for e in ex:
            for g, v in e["muscles"].items():
                if v >= 0.5:  # light involvement (e.g. calves while cycling) doesn't count as "trained"
                    last[g] = day
                if day >= (today - timedelta(days=6)).isoformat():
                    load7[g] += v
    muscles = []
    for g, (zh, side) in GROUPS.items():
        ago = (today - date.fromisoformat(last[g])).days if g in last else None
        status = "fresh" if ago is None or ago > 7 else "recovering" if ago < 2 else "ready"
        muscles.append({"id": g, "name": zh, "side": side, "load7": round(load7[g], 1), "days_ago": ago, "status": status})

    # Suggest: groups that are ready or untouched, least worked this week first, grouped by session type.
    split = {"推": ["chest", "shoulders", "triceps"], "拉": ["lats", "traps", "biceps", "forearms"],
             "腿": ["quads", "hamstrings", "glutes", "calves"], "核心": ["core", "lower_back"]}
    by_id = {m["id"]: m for m in muscles}
    scored = []
    for name, ids in split.items():
        if any(by_id[i]["status"] == "recovering" for i in ids[:2]):
            continue
        need = sum(1 / (1 + by_id[i]["load7"]) for i in ids) / len(ids)
        scored.append((need, name, ids))
    scored.sort(reverse=True)
    def when(i: str) -> str:
        ago = by_id[i]["days_ago"]
        return f"{GROUPS[i][0]}{'還沒練過' if ago is None else f' {ago} 天前練過'}"

    suggestion = [{"session": n, "muscles": [GROUPS[i][0] for i in ids], "why": "、".join(when(i) for i in ids[:2])}
                  for _, n, ids in scored[:2]]

    # Body metrics.
    weights = [{"day": d, "kg": _num(v[-1])} for d, k in sorted(days.items()) for v in [k.get("體重", [])] if v and _num(v[-1])]
    sleep = [{"day": d, "hours": round(_minutes(v[-1]) / 60, 1) if _minutes(v[-1]) else _num(v[-1])}
             for d, k in sorted(days.items()) for v in [k.get("睡眠", [])] if v]
    weight_now = weights[-1]["kg"] if weights else prof["weight"]

    # Nutrition today.
    ds = today.isoformat()
    today_ex = next((s for s in sessions if s["day"] == ds), None)
    tg = targets(prof, weight_now, today_ex["minutes"] if today_ex else 0)
    food_lines = days.get(ds, {}).get("飲食", [])
    cache = _food_cache()
    food = [{"line": l, **(cache.get(l) or {}), "estimated": l in cache} for l in food_lines]
    intake = {k: round(sum(f.get(k, 0) for f in food if f["estimated"])) for k in NUTRIENTS}

    week = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    return {
        "today": ds, "daily_note": f"Daily/{ds}.md",
        "muscles": muscles, "suggestion": suggestion,
        "sessions": sessions[-14:][::-1],
        "week": [{"day": d, "minutes": next((s["minutes"] for s in sessions if s["day"] == d), 0)} for d in week],
        "profile": prof, "activity_levels": [{"value": a, "label": l} for a, l in ACTIVITY],
        "goals": [{"value": k, "label": v[0]} for k, v in GOALS.items()],
        "targets": tg, "food": food, "intake": intake, "pending_food": sum(1 for f in food if not f["estimated"]),
        "weights": weights[-30:], "sleep": sleep[-14:], "weight_now": weight_now,
    }


def ensure_log_lines() -> str:
    import levelup  # one template for the daily note, shared with the 升級系統
    return levelup.ensure_daily_log()
