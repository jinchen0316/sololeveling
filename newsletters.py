"""電子報: find the newsletters in Gmail, group them by sender, and let the user pick.

Choices ("keep" / "skip") survive re-scans and feed the daily briefing: skipped senders are
left out of the mail list, kept senders get their own 電子報 section.
"""

import json
from datetime import datetime
from pathlib import Path

FILE = Path(__file__).parent / "data" / "newsletters.json"
CATEGORIES = ["科技與AI", "財經投資", "商業管理", "職涯學習", "新聞時事", "生活興趣", "購物促銷", "其他"]


def load() -> dict:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {"sources": [], "scanned": None, "days": None}


def _save(d: dict) -> None:
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def scan_prompt(days: int = 30) -> str:
    cats = "、".join(CATEGORIES)
    return f"""請用 Gmail 找出我最近 {days} 天收到的「電子報」：定期寄送的訂閱內容，例如 Substack、媒體或部落格週報、產品更新信、品牌行銷信。
建議查詢：newer_than:{days}d (unsubscribe OR 取消訂閱 OR newsletter OR 電子報 OR substack OR category:promotions OR category:updates OR category:forums)
用 pageSize 50 並持續翻頁（nextPageToken），直到沒有更多結果或已檢視約 300 封。只需要看搜尋結果裡的寄件者、主旨與日期，不必逐封打開。

排除這些（它們不是電子報）：交易與扣款通知、帳單、收據、驗證碼、安全性快訊、行事曆邀請、個人或工作來信。

依寄件者（同一個寄件地址或明顯同一個品牌）分組，每個來源一筆：
- name：來源名稱（品牌或作者）
- email：寄件地址
- category：只能用其中之一：{cats}
- description：一句話說明它寫什麼（繁體中文）
- count：這段期間收到幾封
- last_date：最近一封的日期 YYYY-MM-DD
- subjects：最近 3 封的主旨
- language：中文 或 英文

不要修改、封存、刪除或寄出任何東西。最後只輸出一個 ```json 區塊：
{{"sources": [{{"name": "", "email": "", "category": "", "description": "", "count": 0, "last_date": "", "subjects": [], "language": ""}}]}}"""


def merge(data: dict, days: int) -> dict:
    """Replace counts/samples with the new scan; keep the user's keep/skip decisions."""
    d = load()
    old = {s["email"].lower(): s for s in d["sources"]}
    fresh = []
    for s in data.get("sources") or []:
        email = str(s.get("email") or "").strip().lower()
        if not email or "@" not in email:
            continue
        prev = old.pop(email, {})
        fresh.append({
            "email": email,
            "name": str(s.get("name") or prev.get("name") or email)[:60],
            "category": s.get("category") if s.get("category") in CATEGORIES else "其他",
            "description": str(s.get("description") or "")[:160],
            "count": int(s.get("count") or 0) if str(s.get("count") or "0").isdigit() else 0,
            "last_date": str(s.get("last_date") or "")[:10],
            "subjects": [str(x)[:140] for x in (s.get("subjects") or [])][:3],
            "language": str(s.get("language") or ""),
            "status": prev.get("status", "unset"),
        })
    # Sources not seen this time keep their decision (marked quiet) so a skip is never forgotten.
    for prev in old.values():
        fresh.append({**prev, "count": 0, "quiet": True})
    fresh.sort(key=lambda s: (CATEGORIES.index(s["category"]) if s["category"] in CATEGORIES else 99, -s["count"]))
    d = {"sources": fresh, "scanned": datetime.now().isoformat(timespec="seconds"), "days": days}
    _save(d)
    return d


def set_status(email: str, status: str) -> dict:
    if status not in ("keep", "skip", "unset"):
        raise ValueError("status 只能是 keep、skip 或 unset")
    d = load()
    for s in d["sources"]:
        if s["email"] == email.lower():
            s["status"] = status
            _save(d)
            return s
    raise ValueError("找不到這個來源")


def choices() -> tuple[list[dict], list[dict]]:
    srcs = load()["sources"]
    return [s for s in srcs if s["status"] == "keep"], [s for s in srcs if s["status"] == "skip"]


def mail_step(days: int = 3) -> str:
    """The briefing's mailbox step: only the newsletters the user keeps, nothing else."""
    keep, _ = choices()
    if not keep:
        return "信箱：使用者沒有選擇任何電子報，這一步跳過，不要讀取 Gmail。"
    query = " OR ".join(f"from:{s['email']}" for s in keep)
    names = "、".join(s["name"] for s in keep)
    return (f"用 Gmail 搜尋這些電子報（{names}）最近 {days} 天的新一期，query 用 \"newer_than:{days}d ({query})\"。"
            "逐封用 get_thread 讀內容，每期寫一句話重點，放在 newsletters 欄位（最新的在前，from 用來源名稱）。")


ISSUES_FILE = FILE.parent / "newsletter_issues.json"


def issues_prompt(days: int = 7) -> str:
    return (mail_step(days).replace("放在 newsletters 欄位", "放在 issues 欄位")
            + "\n不要修改任何東西，也不要讀取其他信件。最後只輸出一個 ```json 區塊："
            '{"issues": [{"from": "來源名稱", "subject": "", "summary": "一句話重點", "date": "YYYY-MM-DD", "thread_id": ""}]}')


def save_issues(data: dict) -> dict:
    d = {"issues": [i for i in data.get("issues") or [] if isinstance(i, dict)],
         "fetched": datetime.now().isoformat(timespec="seconds")}
    ISSUES_FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    return d


def load_issues() -> dict:
    try:
        return json.loads(ISSUES_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {"issues": [], "fetched": None}


def digest_prompt(days: int = 7) -> str:
    keep, _ = choices()
    query = " OR ".join(f"from:{s['email']}" for s in keep)
    names = "、".join(s["name"] for s in keep)
    return (f"用 Gmail 讀取過去 {days} 天這些電子報（{names}）的內容，查詢：newer_than:{days}d ({query})。\n"
            "整理成一篇「電子報精選」筆記：開頭用 3–5 點寫本週最值得注意的事；接著每個來源一段，"
            "列出每一期的重點（2–4 點）、為什麼值得看、原文連結（若信中有）。最後列出可延伸成知識筆記的主題，"
            "並用 search_notes 找出知識庫裡相關的既有筆記加上 [[連結]]。\n"
            f"用 create_note 存在 AI/來源摘要/電子報/，檔名「電子報精選 {datetime.now():%Y-%m-%d}」，tags 用 newsletter。")
