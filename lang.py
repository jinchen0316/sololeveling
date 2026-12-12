"""語言: lessons, quizzes, and vocabulary review for English, Japanese, and French.

Each language has a level ladder (CEFR for English/French, JLPT for Japanese) and a syllabus of topics.
Opening a topic asks the AI to write an original lesson (explanation, vocabulary, examples) and a quiz,
cached in data/lang.json and filed as a note in AI/語言/<語言>/. Finishing a quiz scores it, adds the
lesson's words to a review deck (Leitner boxes: 1, 2, 4, 8, 16 days), and earns 魅力 EXP.
"""

import json
import re
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path

import agents
import server as vault

FILE = Path(__file__).parent / "data" / "lang.json"
NOTES = "AI/語言"
BOX_DAYS = [0, 1, 2, 4, 8, 16]

LANGS = {
    "en": {"name": "英文", "speech": "en-US", "levels": ["A1", "A2", "B1", "B2", "C1"]},
    "ja": {"name": "日文", "speech": "ja-JP", "levels": ["N5", "N4", "N3", "N2", "N1"]},
    "fr": {"name": "法文", "speech": "fr-FR", "levels": ["A1", "A2", "B1", "B2", "C1"]},
}

SYLLABUS = {  # topics per level; any other topic can be typed in
    "en": {
        "A1": ["自我介紹與打招呼", "數字、時間與日期", "現在簡單式", "在餐廳點餐", "問路與方向", "家人與朋友"],
        "A2": ["過去簡單式", "比較級與最高級", "旅行與訂房", "購物與殺價", "can / must / should", "描述日常作息"],
        "B1": ["現在完成式", "條件句（if 子句）", "工作面試常用句", "表達意見與同意／不同意", "被動語態", "片語動詞入門"],
        "B2": ["假設語氣", "關係子句", "簡報與會議用語", "商務 email 寫作", "轉述句", "常見搭配詞"],
        "C1": ["倒裝句與強調", "學術與正式寫作", "談判用語", "慣用語與道地說法", "語氣與委婉表達", "辯論與論證"],
    },
    "ja": {
        "N5": ["平假名與片假名", "自我介紹（です／ます）", "數字與時間", "は 和 が", "動詞ます形", "形容詞（い／な）"],
        "N4": ["て形與用法", "た形與過去式", "可能形", "授受動詞（あげる／もらう／くれる）", "比較的說法", "敬語入門"],
        "N3": ["條件形（ば／たら／と／なら）", "被動形", "使役形", "推量（ようだ／らしい／そうだ）", "意志形", "旅行會話"],
        "N2": ["尊敬語與謙讓語", "N2 文法：わけ・はず・べき", "商務日語", "新聞日語閱讀", "擬聲擬態語", "書信與 email"],
        "N1": ["N1 高階文法", "文章語與口語差異", "慣用句與諺語", "論說文閱讀", "正式場合發言", "微妙的語氣差異"],
    },
    "fr": {
        "A1": ["發音規則與字母", "自我介紹與打招呼", "名詞陰陽性與冠詞", "être 與 avoir", "現在式 -er 動詞", "數字與時間"],
        "A2": ["複合過去式（passé composé）", "反身動詞", "在咖啡館與餐廳", "未完成過去式（imparfait）", "近未來式", "問路與交通"],
        "B1": ["直陳式未來式", "代名詞 y 與 en", "條件式", "表達意見與感受", "關係代名詞 qui／que／où", "旅行與住宿"],
        "B2": ["虛擬式（subjonctif）", "被動語態", "轉述句", "論述與連接詞", "商務法語", "常見慣用語"],
        "C1": ["文學與正式語體", "簡單過去式（passé simple）", "細膩的語氣表達", "辯論與論證", "法國文化與時事閱讀", "寫作修辭"],
    },
}

LESSON_PROMPT = """你是一位專業的{lang}老師，學生是以繁體中文為母語的台灣人，程度 {level}。不要使用任何工具。
請寫一堂原創的課，主題：「{topic}」。說明用繁體中文（台灣用語），例句用{lang}。
{reading_rule}
內容要正確、實用，例子貼近生活。最後只輸出一個 ```json 區塊：
{{"title": "課程標題",
  "intro": "這堂課學什麼、為什麼有用（2–3 句）",
  "sections": [{{"heading": "小標", "body": "Markdown 內容：重點說明、規則、表格、例句（例句附中文翻譯）"}}],
  "vocab": [{{"word": "單字或片語", "reading": "{reading_field}", "meaning": "中文意思", "example": "例句", "example_zh": "例句翻譯"}}],
  "quiz": [{{"type": "choice", "q": "題目", "options": ["A", "B", "C", "D"], "answer": "正確選項的完整文字", "explain": "為什麼"}},
           {{"type": "fill", "q": "填空題，用 ___ 表示空格", "answer": "正確答案", "explain": "為什麼"}}]}}
規定：sections 3–5 段；vocab 8–12 個；quiz 8 題（約 6 題選擇、2 題填空），題目要考這堂課教的重點。"""

READING = {
    "en": ("例句和單字不需要特別標音。", "音標（可省略，給空字串）"),
    "ja": ("所有漢字單字在 reading 欄位附上平假名讀音；初級（N5、N4）的例句在漢字後用括號標讀音。", "平假名讀音"),
    "fr": ("單字在 reading 欄位附上近似發音提示（可用 IPA）。", "發音（IPA 或近似讀音）"),
}


def _load() -> dict:
    try:
        d = json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        d = {}
    d.setdefault("lessons", {})
    d.setdefault("results", [])
    d.setdefault("deck", {})
    d.setdefault("level", {})
    return d


def _save(d: dict) -> None:
    FILE.parent.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def set_level(lang: str, level: str) -> dict:
    if lang not in LANGS or level not in LANGS[lang]["levels"]:
        raise ValueError("沒有這個程度")
    d = _load()
    d["level"][lang] = level
    _save(d)
    return d


def _safe(s: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", s).strip()[:60] or "未命名"


def _note(lang: str, lesson: dict) -> str:
    name = LANGS[lang]["name"]
    path = f"{NOTES}/{name}/{lesson['level']} {_safe(lesson['title'])}.md"
    if (vault.VAULT / path).exists():
        return path
    vocab = "\n".join(f"| {v.get('word','')} | {v.get('reading','')} | {v.get('meaning','')} | {v.get('example','')} |" for v in lesson["vocab"])
    body = (f"# {lesson['title']}\n\n> {lesson['intro']}\n\n程度：{lesson['level']}｜主題：{lesson['topic']}\n\n"
            + "\n\n".join(f"## {s['heading']}\n{s['body']}" for s in lesson["sections"])
            + f"\n\n## 單字\n| 單字 | 讀音 | 意思 | 例句 |\n|---|---|---|---|\n{vocab}\n\n_AI 編寫的課程，僅供學習參考。_\n")
    vault.create_note(path, body, tags=["語言", name, lesson["level"]], note_type="lesson")
    return path


async def lesson(lang: str, level: str, topic: str, on_spawn=None) -> dict:
    if lang not in LANGS or level not in LANGS[lang]["levels"]:
        raise ValueError("沒有這個語言或程度")
    topic = topic.strip()[:60]
    if not topic:
        raise ValueError("請輸入主題")
    d = _load()
    key = f"{lang}|{level}|{topic}"
    hit = next((l for l in d["lessons"].values() if l["key"] == key), None)
    if hit:
        return hit
    rule, field = READING[lang]
    prompt = LESSON_PROMPT.format(lang=LANGS[lang]["name"], level=level, topic=topic, reading_rule=rule, reading_field=field)
    text, err = "", None
    async for evt in agents.run_agent("claude", prompt, model="sonnet", readonly=True, on_spawn=on_spawn):
        if evt["type"] == "_finished":
            text, err = evt["text"] or text, evt["error"]
    if not text:
        raise RuntimeError(err or "AI 沒有回應")
    import hardknow  # JSON parser that copes with stray backslashes
    j = hardknow._parse(text)
    quiz = []
    for q in j.get("quiz") or []:
        if not q.get("q") or not q.get("answer"):
            continue
        kind = "choice" if q.get("type") == "choice" and q.get("options") else "fill"
        quiz.append({"type": kind, "q": str(q["q"]), "options": [str(o) for o in q.get("options") or []] if kind == "choice" else [],
                     "answer": str(q["answer"]), "explain": str(q.get("explain", ""))})
    item = {
        "id": uuid.uuid4().hex[:10], "key": key, "lang": lang, "level": level, "topic": topic,
        "title": str(j.get("title") or topic), "intro": str(j.get("intro", "")),
        "sections": [{"heading": str(s.get("heading", "")), "body": str(s.get("body", ""))} for s in j.get("sections") or []],
        "vocab": [{k: str(v.get(k, "")) for k in ("word", "reading", "meaning", "example", "example_zh")} for v in j.get("vocab") or [] if v.get("word")],
        "quiz": quiz, "created": datetime.now().isoformat(timespec="seconds"),
    }
    item["note"] = _note(lang, item)
    d = _load()
    d["lessons"][item["id"]] = item
    _save(d)
    return item


def _norm(s: str) -> str:
    return re.sub(r"[\s。．.,，!！?？'’\"「」]", "", s).lower()


def submit(lesson_id: str, answers: list[str]) -> dict:
    d = _load()
    l = d["lessons"].get(lesson_id)
    if not l:
        raise ValueError("找不到這堂課")
    marks = [_norm(a or "") == _norm(q["answer"]) for q, a in zip(l["quiz"], answers + [""] * len(l["quiz"]))]
    correct = sum(marks)
    result = {"lesson": lesson_id, "lang": l["lang"], "level": l["level"], "topic": l["topic"], "correct": correct,
              "total": len(l["quiz"]), "day": date.today().isoformat(), "at": datetime.now().isoformat(timespec="seconds")}
    d["results"].append(result)
    # Every word of a finished lesson enters the review deck.
    for v in l["vocab"]:
        wid = f"{l['lang']}|{v['word']}"
        if wid not in d["deck"]:
            d["deck"][wid] = {**v, "lang": l["lang"], "lesson": lesson_id, "box": 1, "due": date.today().isoformat()}
    _save(d)
    return {**result, "marks": marks}


def review(word_id: str, known: bool) -> dict:
    d = _load()
    c = d["deck"].get(word_id)
    if not c:
        raise ValueError("找不到這張卡")
    c["box"] = min(5, c["box"] + 1) if known else 1
    c["due"] = (date.today() + timedelta(days=BOX_DAYS[c["box"]])).isoformat()
    _save(d)
    return c


def xp_by_day() -> dict[str, int]:
    """魅力 EXP from quizzes: 10 per finished quiz + 2 per correct answer (levelup caps the daily total)."""
    out: dict[str, int] = {}
    for r in _load()["results"]:
        out[r["day"]] = out.get(r["day"], 0) + 10 + 2 * r["correct"]
    return out


def view() -> dict:
    d = _load()
    today = date.today().isoformat()
    langs = []
    for code, meta in LANGS.items():
        lessons = [l for l in d["lessons"].values() if l["lang"] == code]
        results = [r for r in d["results"] if r["lang"] == code]
        best = {}
        for r in results:
            best[r["lesson"]] = max(best.get(r["lesson"], 0), round(r["correct"] / max(1, r["total"]) * 100))
        deck = [dict(c, id=k) for k, c in d["deck"].items() if c["lang"] == code]
        langs.append({
            "code": code, **meta, "level": d["level"].get(code, meta["levels"][0]), "syllabus": SYLLABUS[code],
            "lessons": [{k: l[k] for k in ("id", "level", "topic", "title", "created")} | {"best": best.get(l["id"])} for l in lessons],
            "quizzes": len(results), "avg": round(sum(r["correct"] / max(1, r["total"]) for r in results) / len(results) * 100) if results else None,
            "words": len(deck), "due": sorted([c for c in deck if c["due"] <= today], key=lambda c: (c["box"], c["due"]))[:30],
            "mastered": sum(1 for c in deck if c["box"] >= 4),
        })
    return {"langs": langs, "today_xp": xp_by_day().get(today, 0)}


def get(lesson_id: str) -> dict:
    l = _load()["lessons"].get(lesson_id)
    if not l:
        raise ValueError("找不到這堂課")
    return l
