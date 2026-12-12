"""Daily briefing: today's calendar, important mail and vault to-dos, gathered by Claude
through the Google connectors and rendered by the dashboard's 今天 page.

Run standalone (used by the scheduled task):
    uv run python briefing.py --daily-note
"""

import asyncio
import json
import os
import re
import sys
from datetime import date, datetime
from pathlib import Path

os.environ.setdefault("VAULT_PATH", r"C:\Users\gtr06\OneDrive\桌面\vault")

import agents  # noqa: E402
import newsletters  # noqa: E402
import server as vault  # noqa: E402

ROOT = Path(__file__).parent
FILE = ROOT / "data" / "briefing.json"

PROMPT = """請幫我準備今天（{today}，{weekday}）的每日簡報。依序：
1. 用 Google 日曆列出今天的所有活動（含時間、地點、視訊連結、與會人數）。
2. {mail_step}
3. 用 obsidian-vault 工具讀取 10-Projects 裡 status 為 active 的專案，找出未完成的待辦（- [ ]），最多 8 項。
4. 根據行程與待辦，給我今天最該專注的 1–3 件事（不要根據信件）。

信箱只看上面指定的電子報；其他任何信件都不要列出、不要提，emails 一律輸出空陣列。

某個服務無法使用（未授權或未連線）時，跳過它並在 notes 說明，不要中斷。不要修改任何東西。

最後只輸出一個 ```json 區塊，格式如下（沒有資料就用空陣列）：
{{
  "summary": "一句話總覽今天",
  "events": [{{"start": "09:30", "end": "10:00", "title": "", "location": "", "link": "", "attendees": 0, "prep": "建議的準備（可空）", "event_id": ""}}],
  "emails": [{{"from": "寄件人名稱", "subject": "", "summary": "一句話重點", "action": "需要回覆｜需要處理｜僅供參考", "important": true, "thread_id": ""}}],
  "todos": [{{"text": "", "source": "10-Projects/某專案.md"}}],
  "newsletters": [{{"from": "來源名稱", "subject": "", "summary": "一句話重點", "thread_id": ""}}],
  "focus": ["今天最該專注的事"],
  "notes": ["例如：Google 日曆尚未授權"]
}}"""

WEEKDAYS = "一二三四五六日"


def load() -> dict | None:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def _extract_json(text: str) -> dict:
    m = re.search(r"```json\s*(\{.*?\})\s*```", text, re.S) or re.search(r"(\{.*\})", text, re.S)
    if not m:
        raise ValueError("簡報沒有回傳 JSON")
    data = json.loads(m.group(1))
    for key in ("events", "emails", "todos", "focus", "notes", "newsletters"):
        data[key] = data.get(key) or []
    data["summary"] = data.get("summary") or ""
    return data


async def generate(on_event=None, on_spawn=None) -> dict:
    """Run Claude with the Google connectors and save the parsed briefing."""
    today = date.today()
    prompt = PROMPT.format(today=today.isoformat(), weekday=f"星期{WEEKDAYS[today.weekday()]}",
                           mail_step=newsletters.mail_step())
    text, error = "", None
    async for evt in agents.run_agent("claude", prompt, model="sonnet", readonly=True, google=True, on_spawn=on_spawn):
        if evt["type"] == "_finished":
            text = evt["text"] or text
            error = evt["error"]
        elif on_event:
            await on_event(evt)
    if not text:
        raise RuntimeError(error or "沒有產生簡報")
    data = _extract_json(text)
    data["date"] = today.isoformat()
    data["generated"] = datetime.now().isoformat(timespec="seconds")
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return data


def gmail_link(thread_id: str) -> str:
    return f"https://mail.google.com/mail/u/0/#all/{thread_id}" if thread_id else ""


def daily_markdown(b: dict) -> str:
    lines = ["## 今日簡報", ""]
    if b.get("summary"):
        lines += [b["summary"], ""]
    if b.get("focus"):
        lines += ["### 今天的重點", *[f"- {f}" for f in b["focus"]], ""]
    if b.get("events"):
        lines.append("### 行程")
        for e in b["events"]:
            when = f"{e.get('start', '')}–{e.get('end', '')}".strip("–")
            extra = f"（{e['location']}）" if e.get("location") else ""
            lines.append(f"- {when} {e.get('title', '')}{extra}")
        lines.append("")
    if b.get("emails"):
        lines.append("### 待處理的信")
        for m in b["emails"]:
            link = gmail_link(m.get("thread_id", ""))
            subject = f"[{m.get('subject', '')}]({link})" if link else m.get("subject", "")
            lines.append(f"- {m.get('from', '')}：{subject} — {m.get('summary', '')}（{m.get('action', '')}）")
        lines.append("")
    if b.get("newsletters"):
        lines.append("### 電子報")
        for n in b["newsletters"]:
            link = gmail_link(n.get("thread_id", ""))
            subject = f"[{n.get('subject', '')}]({link})" if link else n.get("subject", "")
            lines.append(f"- {n.get('from', '')}：{subject} — {n.get('summary', '')}")
        lines.append("")
    if b.get("todos"):
        lines.append("### 專案待辦")
        for t in b["todos"]:
            src = Path(t.get("source", "")).stem
            lines.append(f"- [ ] {t.get('text', '')}" + (f"（[[{src}]]）" if src else ""))
        lines.append("")
    lines.append(f"_由 Vault Agent 於 {b.get('generated', '')[11:16]} 產生_")
    return "\n".join(lines)


def write_daily_note(b: dict) -> str:
    """Create today's daily note (or append the briefing to it). Returns the vault path."""
    path = f"Daily/{b.get('date') or date.today().isoformat()}.md"
    body = daily_markdown(b)
    if (vault.VAULT / path).exists():
        vault.append_to_note(path, "\n" + body)
    else:
        vault.create_note(path, f"# {path[6:16]}\n\n{body}", tags=["daily"], note_type="daily")
    return path


async def _main() -> None:
    import subprocess

    b = await generate()
    print(json.dumps({k: len(v) if isinstance(v, list) else v for k, v in b.items()}, ensure_ascii=False))
    if "--daily-note" in sys.argv:
        # Keep the user's own edits (ledger entries, notes) out of the briefing's commit.
        subprocess.run(["git", "-C", str(vault.VAULT), "add", "-A"], capture_output=True)
        subprocess.run(["git", "-C", str(vault.VAULT), "commit", "-q", "-m",
                        f"手動修改 {datetime.now():%Y-%m-%d %H:%M}（每日簡報前自動存檔）"], capture_output=True)
        path = write_daily_note(b)
        subprocess.run(["git", "-C", str(vault.VAULT), "add", "-A"], capture_output=True)
        subprocess.run(["git", "-C", str(vault.VAULT), "commit", "-q", "-m",
                        f"agent: {datetime.now():%Y-%m-%d %H:%M} (每日簡報)"], capture_output=True)
        print("wrote", path)


if __name__ == "__main__":
    asyncio.run(_main())
