"""Activity rewards outside the daily note: things the user did in the dashboard that are real effort.

- 讀完一本書（書架標成「讀完」）: 智力 +40 EXP, 25 gold; with a 心得 of at least 10 characters, +10 more.
- 知識地圖標記「懂了」（書庫、車庫、酒窖的主題，或任何概念頁）: 智力 +15 EXP, 5 gold, at most 6 a day.

AI-made things (summaries, explanations, recommendations) never pay — only what the user does.
Returned in the same shape as map places, so levelup folds them into stat XP and gold.
"""

import json

BOOK_XP, BOOK_NOTE_XP, BOOK_GOLD = 40, 10, 25
KNOW_XP, KNOW_GOLD, KNOW_DAILY = 15, 5, 6


def _books() -> list[dict]:
    import books
    try:
        return json.loads(books.FILE.read_text(encoding="utf-8")).get("books", [])
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def activity_rewards() -> list[dict]:
    import hardknow
    out = []
    for b in _books():
        if b.get("status") == "done" and b.get("finished"):
            xp = BOOK_XP + (BOOK_NOTE_XP if len((b.get("note") or "").strip()) >= 10 else 0)
            out.append({"day": b["finished"], "stat": "智力", "xp": xp, "gold": BOOK_GOLD, "label": f"讀完《{b['title']}》"})
    per_day: dict[str, int] = {}
    for c in sorted(hardknow.concepts().values(), key=lambda c: c.get("known_at") or ""):
        day = c.get("known_at")
        if not c.get("known") or not day:
            continue
        per_day[day] = per_day.get(day, 0) + 1
        if per_day[day] <= KNOW_DAILY:
            out.append({"day": day, "stat": "智力", "xp": KNOW_XP, "gold": KNOW_GOLD, "label": f"學會「{c.get('name', '')}」"})
    return out


def rules() -> list[dict]:
    """Shown on the 狀態 page so the user knows what pays."""
    return [
        {"what": "書架上把書標成「讀完」", "reward": f"智力 +{BOOK_XP}（寫心得再 +{BOOK_NOTE_XP}）· {BOOK_GOLD} 金"},
        {"what": "知識地圖把主題標成「懂了」", "reward": f"智力 +{KNOW_XP} · {KNOW_GOLD} 金（每天最多 {KNOW_DAILY} 個）"},
        {"what": "西洋棋對戰", "reward": "智力 +5～150 · 金幣（每天前 5 盤）"},
        {"what": "語言測驗", "reward": "魅力 +10 起"},
        {"what": "在地圖上完成旅程", "reward": "依類別給屬性與金幣"},
    ]

