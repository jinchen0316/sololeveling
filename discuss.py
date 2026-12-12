"""Round-table discussions between Claude and Gemini, with the user able to chime in.

Each speaking turn is a fresh read-only headless run that sees the whole transcript,
so either CLI can join at any point. A moderator pass (Claude) closes each session
with consensus / disagreements / next steps.
"""

import json
import re
import uuid
from datetime import datetime
from pathlib import Path

from agents import AGENTS

DATA = Path(__file__).parent / "data"
FILE = DATA / "discussions.json"
NAMES = {"claude": "Claude", "gemini": "Gemini", "user": "使用者", "moderator": "主持人"}


def load_all() -> list[dict]:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def get(discussion_id: str) -> dict | None:
    return next((d for d in load_all() if d["id"] == discussion_id), None)


def save(d: dict) -> None:
    rest = [x for x in load_all() if x["id"] != d["id"]]
    d["updated"] = datetime.now().isoformat(timespec="seconds")
    FILE.write_text(json.dumps([d, *rest][:200], ensure_ascii=False, indent=1), encoding="utf-8")


def create(topic: str, participants: list[str], use_vault: bool) -> dict:
    d = {"id": uuid.uuid4().hex[:12], "topic": topic.strip(), "participants": participants,
         "use_vault": use_vault, "created": datetime.now().isoformat(timespec="seconds"),
         "messages": [], "summary": None, "round": 0, "note": None}
    save(d)
    return d


def transcript(d: dict, limit_chars: int = 14000) -> str:
    lines = []
    for m in d["messages"]:
        who = NAMES.get(m["speaker"], m["speaker"])
        lines.append(f"【{who}】{m['text'].strip()}")
    text = "\n\n".join(lines)
    return text if len(text) <= limit_chars else "…（較早的內容已省略）\n\n" + text[-limit_chars:]


def turn_prompt(d: dict, speaker: str) -> str:
    me = AGENTS[speaker]["label"]
    others = [AGENTS[p]["label"] for p in d["participants"] if p != speaker]
    vault_line = ("你可以使用 obsidian-vault 工具（search_notes、read_note 等）查閱使用者的筆記作為依據，"
                  "但不能修改任何檔案。" if d["use_vault"] else "這次不需要查閱使用者的筆記。")
    history = transcript(d)
    first = not any(m["speaker"] in AGENTS for m in d["messages"])
    task = ("你先開場：提出你對這個主題的核心觀點與理由，並點出你認為最值得討論的 1–2 個關鍵問題。"
            if first else
            "現在輪到你。直接回應前面的發言：明確說出你同意哪一點、不同意哪一點（以及為什麼），"
            "補充新的論點、例子或證據。如果使用者有插話，優先回應使用者。")
    return f"""你是 {me}，正在和 {'、'.join(others)} 進行圓桌討論，使用者也在場並可能插話。

主題：{d['topic']}

{vault_line}

目前的討論紀錄：
{history or '（尚無發言）'}

{task}

規則：用繁體中文；150–300 字；不要寒暄、不要重複別人說過的內容、不要替別人發言；
可以有立場，但要講理由。只輸出你的發言內容本身。"""


def summary_prompt(d: dict) -> str:
    return f"""你是這場圓桌討論的主持人。根據下面的完整紀錄，整理出結論。

主題：{d['topic']}

討論紀錄：
{transcript(d, 20000)}

用繁體中文、Markdown 輸出以下四段，每段 2–5 個條列，具體、不要空話：
## 共識
## 分歧
## 待釐清的問題
## 建議的下一步
只輸出這四段。"""


def note_markdown(d: dict) -> str:
    who = "、".join(AGENTS[p]["label"] for p in d["participants"])
    parts = [f"# 討論：{d['topic']}", "", f"參與者：{who}、使用者 · {d['created'][:10]}", ""]
    if d.get("summary"):
        parts += [d["summary"].strip(), ""]
    parts += ["## 討論紀錄", ""]
    current = None
    for m in d["messages"]:
        if m.get("round") != current and m["speaker"] != "user":
            current = m.get("round")
            parts += [f"### 第 {current} 輪", ""]
        parts += [f"**{NAMES.get(m['speaker'], m['speaker'])}**：{m['text'].strip()}", ""]
    return "\n".join(parts)


def note_path(topic: str) -> str:
    safe = re.sub(r'[\\/:*?"<>|#\[\]^]', " ", topic).strip()[:50] or "未命名"
    return f"AI/討論/討論 - {safe}.md"
