"""西洋棋: games against ranked engine opponents in the 副本 area.

The engine (Stockfish, lite single-threaded WASM) runs in the browser; each rank is a strength setting.
A finished game is posted here and kept in data/chess.json. Games earn 智力 EXP and gold:
win full reward, draw half, loss a small consolation. Only the first DAILY_REWARDED games each day pay,
so the board can't be farmed.
"""

import json
import uuid
from datetime import date, datetime
from pathlib import Path

FILE = Path(__file__).parent / "data" / "chess.json"
DAILY_REWARDED = 5
STAT = "智力"

# rank → opponent. skill = Stockfish "Skill Level" (0–20); depth/movetime cap its search;
# random = chance the opponent plays a random legal move instead (keeps the low ranks beatable).
OPPONENTS = [
    {"rank": "E", "name": "木樁兵", "lore": "只會往前走的訓練木偶，常常把棋子送給你。", "elo": 400, "random": 0.45, "skill": 0, "depth": 1, "movetime": 60, "xp": 15, "gold": 10},
    {"rank": "D", "name": "哥布林斥候", "lore": "會抓你漏掉的棋子，但看不遠。", "elo": 800, "random": 0.2, "skill": 3, "depth": 3, "movetime": 150, "xp": 25, "gold": 20},
    {"rank": "C", "name": "骷髏騎士", "lore": "懂基本戰術：雙重攻擊、牽制。", "elo": 1200, "random": 0.06, "skill": 7, "depth": 6, "movetime": 300, "xp": 40, "gold": 35},
    {"rank": "B", "name": "暗影主教", "lore": "佈局穩健，會等你犯錯。", "elo": 1600, "random": 0, "skill": 11, "depth": 10, "movetime": 500, "xp": 60, "gold": 60},
    {"rank": "A", "name": "冰霜女王", "lore": "計算深遠，殘局冷酷。", "elo": 2000, "random": 0, "skill": 16, "depth": 14, "movetime": 800, "xp": 90, "gold": 100},
    {"rank": "S", "name": "棋盤之王", "lore": "傳說中從未輸過的君主。", "elo": 2800, "random": 0, "skill": 20, "depth": 22, "movetime": 1500, "xp": 150, "gold": 200},
]
BY_RANK = {o["rank"]: o for o in OPPONENTS}
RESULTS = {"win": 1.0, "draw": 0.5, "loss": 0.0}
LOSS_XP = 5


def _load() -> dict:
    try:
        d = json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        d = {}
    d.setdefault("games", [])
    return d


def _save(d: dict) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def _reward(rank: str, result: str) -> tuple[int, int]:
    o = BY_RANK[rank]
    if result == "win":
        return o["xp"], o["gold"]
    if result == "draw":
        return o["xp"] // 2, o["gold"] // 2
    return LOSS_XP, 0


def _paid(games: list[dict]) -> list[tuple[dict, int, int]]:
    """Each game with the XP and gold it actually earned (0 past the daily limit)."""
    per_day: dict[str, int] = {}
    out = []
    for g in games:
        n = per_day.get(g["day"], 0)
        per_day[g["day"]] = n + 1
        xp, gold = _reward(g["rank"], g["result"]) if n < DAILY_REWARDED else (0, 0)
        out.append((g, xp, gold))
    return out


def rewards() -> list[dict]:
    """XP and gold per game, in the shape levelup uses for map places."""
    return [{"day": g["day"], "stat": STAT, "xp": xp, "gold": gold, "label": f"西洋棋 vs {BY_RANK[g['rank']]['name']}"}
            for g, xp, gold in _paid(_load()["games"]) if xp or gold]


def record(rank: str, color: str, result: str, reason: str, moves: list[str], pgn: str = "") -> dict:
    if rank not in BY_RANK:
        raise ValueError("未知的對手")
    if result not in RESULTS:
        raise ValueError("未知的結果")
    if color not in ("w", "b"):
        raise ValueError("未知的執子顏色")
    if len(moves) < 2 and result != "loss":
        raise ValueError("棋局太短，不列入紀錄")
    d = _load()
    g = {"id": uuid.uuid4().hex[:8], "day": date.today().isoformat(), "at": datetime.now().isoformat(timespec="seconds"),
         "rank": rank, "color": color, "result": result, "reason": str(reason)[:40],
         "moves": [str(m)[:10] for m in moves][:600], "pgn": str(pgn)[:20000]}
    d["games"].append(g)
    _save(d)
    _, xp, gold = _paid(d["games"])[-1]
    return {"game": g, "xp": xp, "gold": gold}


def view() -> dict:
    games = _load()["games"]
    paid = _paid(games)
    today = date.today().isoformat()
    record_by = {}
    for o in OPPONENTS:
        mine = [g for g in games if g["rank"] == o["rank"]]
        record_by[o["rank"]] = {r: sum(1 for g in mine if g["result"] == r) for r in RESULTS}
    history = [{**{k: g[k] for k in ("id", "day", "at", "rank", "color", "result", "reason")},
                "plies": len(g["moves"]), "xp": xp, "gold": gold, "opponent": BY_RANK[g["rank"]]["name"], "review": g.get("review")}
               for g, xp, gold in paid]
    return {
        "opponents": [{**o, "record": record_by[o["rank"]]} for o in OPPONENTS],
        "history": history[::-1][:30],
        "today_games": sum(1 for g in games if g["day"] == today),
        "daily_rewarded": DAILY_REWARDED,
        "totals": {r: sum(1 for g in games if g["result"] == r) for r in RESULTS},
    }


def save_review(gid: str, summary: dict) -> dict:
    """The post-game review's summary (accuracy, blunders, mistakes, inaccuracies), shown in the battle log."""
    d = _load()
    g = next((x for x in d["games"] if x["id"] == gid), None)
    if not g:
        raise ValueError("找不到這盤棋")
    g["review"] = {k: int(summary.get(k, 0)) for k in ("accuracy", "blunders", "mistakes", "inaccuracies")}
    _save(d)
    return g["review"]


def game(gid: str) -> dict:
    for g in _load()["games"]:
        if g["id"] == gid:
            return g
    raise ValueError("找不到這盤棋")
