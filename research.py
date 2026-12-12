"""新增文件: AI gathers material for a topic along a thinking framework; the user writes the note.

A research session holds the framework, the AI's material (sections → items with sources),
the user's draft (autosaved) and which items the user actually used, so the saved note
cites only those sources.
"""

import json
import re
import uuid
from datetime import date, datetime
from pathlib import Path

import agents
import server as vault

FILE = Path(__file__).parent / "data" / "research.json"

FRAMEWORKS = [
    {"id": "overview", "label": "主題概覽", "hint": "快速搞懂一個新主題", "sections": [
        {"title": "是什麼", "guide": "定義、範圍、與相近概念的差別"},
        {"title": "為什麼重要", "guide": "價值、影響、現況與趨勢（附數據）"},
        {"title": "核心概念", "guide": "理解這個主題必須知道的 3–6 個關鍵概念"},
        {"title": "實際例子", "guide": "具體案例、應用場景"},
        {"title": "常見誤解與爭議", "guide": "常見錯誤理解、正反意見"},
        {"title": "延伸資源", "guide": "值得讀的書、文章、課程、人物"},
    ]},
    {"id": "5w1h", "label": "5W1H", "hint": "事件、專案、現象的完整拆解", "sections": [
        {"title": "What 是什麼", "guide": "發生了什麼、內容是什麼"},
        {"title": "Why 為什麼", "guide": "原因、動機、背景"},
        {"title": "Who 誰", "guide": "相關的人、組織、利害關係人"},
        {"title": "When 何時", "guide": "時間線、關鍵時間點"},
        {"title": "Where 何地", "guide": "地點、市場、適用範圍"},
        {"title": "How 如何", "guide": "運作方式、步驟、方法"},
    ]},
    {"id": "swot", "label": "SWOT", "hint": "評估一個產品、公司或計畫", "sections": [
        {"title": "優勢 Strengths", "guide": "內部的長處、資源、差異化"},
        {"title": "劣勢 Weaknesses", "guide": "內部的限制、缺點"},
        {"title": "機會 Opportunities", "guide": "外部趨勢、可以利用的變化"},
        {"title": "威脅 Threats", "guide": "外部風險、競爭、法規"},
    ]},
    {"id": "compare", "label": "比較分析", "hint": "在幾個選項之間做比較", "sections": [
        {"title": "選項", "guide": "主要的候選選項（3–5 個）與一句話介紹"},
        {"title": "比較維度", "guide": "應該用哪些標準比較（價格、功能、學習曲線…）"},
        {"title": "各選項優缺點", "guide": "每個選項的優點與缺點，盡量具體"},
        {"title": "適用情境", "guide": "什麼情況適合哪個選項"},
        {"title": "結論建議", "guide": "綜合判斷與建議（說明理由）"},
    ]},
    {"id": "feynman", "label": "費曼學習法", "hint": "把一個概念真正學懂", "sections": [
        {"title": "一句話解釋", "guide": "用小學生聽得懂的話說明"},
        {"title": "核心原理", "guide": "背後的機制與關鍵概念"},
        {"title": "類比與例子", "guide": "生活化的類比、具體例子"},
        {"title": "常見誤解", "guide": "初學者容易搞錯的地方"},
        {"title": "自我測驗", "guide": "可以用來檢驗自己是否真懂的問題"},
    ]},
    {"id": "decision", "label": "決策分析", "hint": "要不要做、該怎麼選", "sections": [
        {"title": "問題定義", "guide": "真正要決定的是什麼、限制條件"},
        {"title": "可行選項", "guide": "有哪些做法（包含不做）"},
        {"title": "評估標準", "guide": "用什麼標準判斷、各自權重"},
        {"title": "風險與代價", "guide": "每個選項可能的風險、成本、機會成本"},
        {"title": "建議與下一步", "guide": "建議的選擇與具體下一步"},
    ]},
]
FRAMEWORK_BY_ID = {f["id"]: f for f in FRAMEWORKS}

_RULES = """要求：
- 用網路搜尋找可靠、盡量新的資料（優先官方、學術、知名媒體），每個段落 {per} 個重點。
- 每個重點要具體（數字、例子、引述），附上來源標題與網址；若是你的推論或沒有網路來源，source_url 留空並在 detail 說明。
- 也用知識庫工具（search_notes、read_note）找使用者既有的相關筆記，把路徑列在 related_notes。
- 這些是素材，不要寫成完整文章；使用者會自己整理。不要修改任何檔案。
- 全部使用繁體中文（台灣用語）；專有名詞可保留原文。"""

_OUTPUT = """最後只輸出一個 ```json 區塊，格式如下：
{{"summary": "兩三句話的主題概述", "sections": [{{"title": "段落名稱（與上面一致）", "items": [{{"point": "一句話重點", "detail": "1–3 句補充說明", "source_title": "來源標題", "source_url": "https://…"}}]}}], "related_notes": ["vault 內的筆記路徑"]}}"""


# ---------- persistence ----------

def load_all() -> list[dict]:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return []


def get(rid: str) -> dict | None:
    return next((r for r in load_all() if r["id"] == rid), None)


def save(r: dict) -> None:
    rest = [x for x in load_all() if x["id"] != r["id"]]
    r["updated"] = datetime.now().isoformat(timespec="seconds")
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps([r, *rest][:100], ensure_ascii=False, indent=1), encoding="utf-8")


def create(topic: str, framework_id: str, focus: str = "", custom_sections: list[str] | None = None) -> dict:
    if framework_id == "custom":
        names = [s.strip() for s in (custom_sections or []) if s.strip()][:8]
        if not names:
            raise ValueError("自訂框架至少需要一個段落")
        framework = {"id": "custom", "label": "自訂", "sections": [{"title": n, "guide": ""} for n in names]}
    else:
        framework = FRAMEWORK_BY_ID.get(framework_id)
        if not framework:
            raise ValueError("未知的框架")
    skeleton = f"# {topic.strip()}\n\n" + "".join(f"## {s['title']}\n\n" for s in framework["sections"])
    r = {"id": uuid.uuid4().hex[:10], "topic": topic.strip(), "focus": focus.strip(),
         "framework": {"id": framework["id"], "label": framework["label"], "sections": framework["sections"]},
         "status": "new", "created": datetime.now().isoformat(timespec="seconds"),
         "summary": "", "sections": [{"title": s["title"], "items": []} for s in framework["sections"]],
         "related_notes": [], "draft": skeleton, "used": [], "note": None, "agent": None, "error": None}
    save(r)
    return r


# ---------- prompts & parsing ----------

def full_prompt(r: dict) -> str:
    sections = "\n".join(f"{i}. {s['title']}" + (f" — {s['guide']}" if s.get("guide") else "")
                         for i, s in enumerate(r["framework"]["sections"], 1))
    focus = f"使用者想聚焦在：{r['focus']}\n" if r.get("focus") else ""
    return (f"你是研究助理。主題：{r['topic']}\n{focus}\n請依照「{r['framework']['label']}」框架蒐集資料，"
            f"框架包含以下段落：\n{sections}\n\n{_RULES.format(per='3–6')}\n\n{_OUTPUT}")


def more_prompt(r: dict, section_title: str) -> str:
    section = next((s for s in r["sections"] if s["title"] == section_title), {"items": []})
    known = "\n".join(f"- {it['point']}" for it in section["items"]) or "（尚無）"
    guide = next((s.get("guide", "") for s in r["framework"]["sections"] if s["title"] == section_title), "")
    return (f"你是研究助理。主題：{r['topic']}\n只針對「{section_title}」這個段落（{guide}）再蒐集新的資料。\n"
            f"已經有的重點如下，請找**不重複**的新內容：\n{known}\n\n{_RULES.format(per='3–5')}\n\n"
            + _OUTPUT.replace("段落名稱（與上面一致）", section_title))


def parse_json(text: str) -> dict:
    """The JSON object an AI reply ends with (fenced or bare)."""
    m = re.search(r"```json\s*(\{.*\})\s*```", text, re.S) or re.search(r"(\{.*\})", text, re.S)
    if not m:
        raise ValueError("AI 沒有回傳可讀的結果")
    return json.loads(m.group(1))


def parse(text: str) -> dict:
    data = parse_json(text)
    for s in data.get("sections") or []:
        for it in s.get("items") or []:
            it["id"] = uuid.uuid4().hex[:8]
            for k in ("point", "detail", "source_title", "source_url"):
                it[k] = str(it.get(k) or "").strip()
    return data


def merge(r: dict, data: dict) -> dict:
    """Fold AI results into the session, matching sections by title (falling back to order)."""
    by_title = {s["title"]: s for s in r["sections"]}
    for i, s in enumerate(data.get("sections") or []):
        target = by_title.get(s.get("title")) or (r["sections"][i] if i < len(r["sections"]) else None)
        if target is not None:
            target["items"].extend(s.get("items") or [])
    if data.get("summary") and not r.get("summary"):
        r["summary"] = data["summary"]
    notes = [n for n in data.get("related_notes") or []
             if isinstance(n, str) and (vault.VAULT / n).is_file() and not vault._is_system(vault.VAULT / n)]
    r["related_notes"] = list(dict.fromkeys([*r["related_notes"], *notes]))
    return r


def pick_agent(preferred: str | None) -> str:
    if preferred in ("claude", "gemini"):
        return preferred
    return "gemini" if agents.gemini_status()["ready"] else "claude"


# ---------- saving into the vault ----------

def _safe(text: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", text).strip()[:80] or "未命名"


def related(r: dict) -> list[str]:
    """Related notes that still exist and aren't system files (rules, agent memory, attachments)."""
    return [p for p in r.get("related_notes") or []
            if (vault.VAULT / p).is_file() and not vault._is_system(vault.VAULT / p)]


def _drop_empty_sections(md: str) -> str:
    """Framework headings the user never wrote under shouldn't end up in the note."""
    blocks = re.split(r"(?m)^(?=## )", md)
    kept = [b for b in blocks if not (b.startswith("## ") and not b.split("\n", 1)[-1].strip())]
    return "".join(kept).strip()


def save_note(r: dict, title: str, folder: str, tags: list[str], with_sources: bool, with_related: bool) -> str:
    body = _drop_empty_sections(r["draft"].strip())
    used = set(r.get("used") or [])
    sources = []
    for s in r["sections"]:
        for it in s["items"]:
            if it["id"] in used and it.get("source_url") and it["source_url"] not in [x[1] for x in sources]:
                sources.append((it.get("source_title") or it["source_url"], it["source_url"]))
    if with_sources and sources:
        body += "\n\n## 參考資料\n" + "\n".join(f"- [{t}]({u})" for t, u in sources)
    if with_related and related(r):
        body += "\n\n## 相關筆記\n" + "\n".join(f"- [[{Path(p).stem}]]" for p in related(r))
    folder = folder.strip().strip("/") or "00-Inbox"
    path = f"{folder}/{_safe(title)}.md"
    if (vault.VAULT / path).exists():
        path = f"{folder}/{_safe(title)} {date.today():%Y%m%d}-{datetime.now():%H%M}.md"
    result = vault.create_note(path, body, tags=tags, note_type="note")
    if not result.startswith("Created"):
        raise RuntimeError(result)
    return path
