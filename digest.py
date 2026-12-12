"""今日簡報: one morning page drawn from every area of the dashboard — no AI call, so it's instant and free.

Sections (each skipped when there's nothing to say): today's focus, calendar (from the Google briefing when it
ran today), training, reading, learning, words due for review, a card to revisit, watched companies'
new announcements / revenue / filings, the paper account, and car-news headlines.

Cached per day in data/digest.json. It can be written into today's daily note under 「## 今日簡報」 — the
section that belongs to the AI — replacing only that section and never touching the user's own lines.
"""

import json
import random
import re
from datetime import date, datetime, timedelta
from pathlib import Path

import server as vault

FILE = Path(__file__).parent / "data" / "digest.json"
SECTION = "## 今日簡報"


def _safe(fn, default=None):
    try:
        return fn()
    except Exception:  # noqa: BLE001 — one area failing never blanks the whole brief
        return default


def _training() -> dict | None:
    import vit
    v = vit.view()
    rec = [m["name"] for m in v["muscles"] if m["status"] == "recovering"]
    s = v["suggestion"][0] if v["suggestion"] else None
    return {"session": s["session"] if s else "", "muscles": s["muscles"] if s else [], "why": s["why"] if s else "",
            "recovering": rec}


def _reading() -> dict | None:
    import books
    d = books.view()
    reading = [b["title"] for b in d["books"] if b["status"] == "reading"]
    by_id = {b["id"]: b for b in d["books"]}
    nxt = [{"title": by_id[x["id"]]["title"], "why": x["why"]} for x in ((d.get("recs") or {}).get("from_shelf") or []) if x["id"] in by_id
           and by_id[x["id"]]["status"] != "reading"][:1]
    if not reading and not nxt:
        return None
    return {"reading": reading, "next": nxt}


def _learning() -> dict | None:
    import curriculum
    out = []
    for domain, label, view in (("science", "書庫", "hardknow"), ("car", "汽車", "carknow"), ("drink", "酒類", "drinkknow")):
        v = curriculum.view(domain)
        ready = [t["id"] for t in v["topics"] if t["ready"]]
        known = sum(1 for t in v["topics"] if t["known"])
        if ready:
            day = date.today().toordinal()
            out.append({"map": label, "view": view, "topic": ready[day % len(ready)], "known": known, "total": len(v["topics"])})
    return {"maps": out} if out else None


def _words() -> dict | None:
    import lang
    v = lang.view()
    due = [{"lang": x["name"], "due": len(x["due"])} for x in v["langs"] if x["due"]]
    return {"due": due} if due else None


def _card() -> dict | None:
    import zettel
    cs = zettel.cards()
    if cs:
        old = sorted(cs, key=lambda c: c["mtime"])[: max(3, len(cs) // 3)]  # resurface something not touched lately
        c = random.Random(date.today().toordinal()).choice(old)
        return {"kind": "card", "title": c["title"], "path": c["path"]}
    wiki = sorted((vault.VAULT / "AI" / "Wiki" / "概念").glob("*.md"))
    if wiki:
        p = random.Random(date.today().toordinal()).choice(wiki)
        return {"kind": "wiki", "title": p.stem, "path": str(p.relative_to(vault.VAULT)).replace("\\", "/")}
    return None


def _companies() -> list[dict]:
    import company
    s = company._settings()
    if not s["watch"]:
        return []
    company.refresh_tw()
    h = company._hist()
    since = (date.today() - timedelta(days=2)).isoformat()
    out = []
    for w in s["watch"]:
        kind, _, key = w["id"].partition(":")
        items = []
        if kind == "tw":
            for n in h["news"].get(key, [])[:5]:
                if n["date"] >= since:
                    items.append({"kind": "重大訊息", "text": n["title"], "date": n["date"]})
            rev = sorted(h["revenue"].get(key, {}).values(), key=lambda r: str(r["month"]))
            if rev and rev[-1].get("yoy") is not None:
                r = rev[-1]
                items.append({"kind": "月營收", "text": f"{r['month']} 年增 {r['yoy']:+.1f}%" + (f"（{r['note']}）" if r.get("note") and r["note"] != "-" else ""), "date": ""})
        elif kind == "us":
            sub = company._json(f"https://data.sec.gov/submissions/CIK{str(int(key)).zfill(10)}.json")
            rec = (sub or {}).get("filings", {}).get("recent", {}) if isinstance(sub, dict) else {}
            for i in range(min(40, len(rec.get("form", [])))):
                if rec["filingDate"][i] >= since and rec["form"][i] in ("10-K", "10-Q", "8-K", "20-F", "6-K", "DEF 14A"):
                    items.append({"kind": rec["form"][i], "text": company.FORM_NOTE.get(rec["form"][i], ""), "date": rec["filingDate"][i]})
        out.append({"id": w["id"], "label": w["label"], "items": items})
    return out


def _paper() -> dict | None:
    import quant
    st = quant._state()["account"]
    if not st["orders"]:
        return None
    a = quant.account()
    hist = a["history"]
    prev = hist[-2]["equity"] if len(hist) > 1 else a["start_cash"]
    return {"total": a["total"], "change": a["total"] - prev, "return": a["return"], "positions": len(a["positions"])}


def _news() -> list[dict]:
    import hobby
    items = hobby.news()
    zh = [x for x in items if x["lang"] == "zh"][:2]
    en = [x for x in items if x["lang"] == "en"][:1]
    return [{"title": x["title"], "link": x["link"], "source": x["source"]} for x in zh + en]


def _calendar() -> dict | None:
    import briefing
    b = briefing.load() or {}
    if b.get("date") != date.today().isoformat():
        return None
    return {"events": b.get("events") or [], "todos": (b.get("todos") or [])[:5]}


def build() -> dict:
    import levelup
    lv = levelup.view()
    left = [q["title"] for q in lv["quests"] if not q["done"]]
    d = {
        "date": date.today().isoformat(), "generated": datetime.now().isoformat(timespec="minutes"),
        "player": {"level": lv["level"], "rank": lv["rank"], "gold": lv["gold"], "streak": lv["streak"]},
        "quests_left": left,
        "calendar": _safe(_calendar), "training": _safe(_training), "reading": _safe(_reading),
        "learning": _safe(_learning), "words": _safe(_words), "card": _safe(_card),
        "companies": _safe(_companies, []), "paper": _safe(_paper), "news": _safe(_news, []),
        "rules": lv.get("reward_rules", []),
    }
    focus = []
    if left:
        focus.append(f"完成每日任務：{'、'.join(left)}")
    if d["training"] and d["training"]["session"]:
        focus.append(f"練{d['training']['session']}（{'、'.join(d['training']['muscles'][:3])}）")
    if d["reading"] and d["reading"]["reading"]:
        focus.append(f"讀《{d['reading']['reading'][0]}》")
    d["focus"] = focus[:3]
    FILE.parent.mkdir(parents=True, exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    return d


def get(refresh: bool = False) -> dict:
    if not refresh:
        try:
            d = json.loads(FILE.read_text(encoding="utf-8"))
            if d.get("date") == date.today().isoformat():
                return d
        except (FileNotFoundError, json.JSONDecodeError):
            pass
    return build()


def markdown(d: dict) -> str:
    lines = [SECTION, ""]
    if d["focus"]:
        lines += ["### 今天的重點", *[f"- {x}" for x in d["focus"]], ""]
    cal = d.get("calendar")
    if cal and cal["events"]:
        lines.append("### 行程")
        lines += [f"- {e.get('start', '')}–{e.get('end', '')} {e.get('title', '')}".replace("– ", " ") for e in cal["events"]]
        lines.append("")
    t = d.get("training")
    if t and (t["session"] or t["recovering"]):
        lines.append("### 訓練")
        if t["session"]:
            lines.append(f"- 建議：{t['session']}（{'、'.join(t['muscles'])}）— {t['why']}")
        if t["recovering"]:
            lines.append(f"- 恢復中：{'、'.join(t['recovering'])}")
        lines.append("")
    r = d.get("reading")
    if r:
        lines.append("### 閱讀")
        lines += [f"- 在讀：《{x}》" for x in r["reading"]] + [f"- 下一本：《{x['title']}》— {x['why']}" for x in r["next"]]
        lines.append("")
    lr = d.get("learning")
    if lr:
        lines.append("### 學習")
        lines += [f"- {m['map']}：可以學「{m['topic']}」（已懂 {m['known']}/{m['total']}）" for m in lr["maps"]]
        if d.get("words"):
            lines += [f"- {w['lang']}單字待複習 {w['due']} 個" for w in d["words"]["due"]]
        lines.append("")
    c = d.get("card")
    if c:
        lines += ["### 回顧", f"- [[{Path(c['path']).stem}]]", ""]
    comp = [x for x in d.get("companies") or [] if x["items"]]
    if comp:
        lines.append("### 追蹤公司")
        for x in comp:
            lines += [f"- {x['label']}｜{i['kind']}：{i['text']}" for i in x["items"]]
        lines.append("")
    if d.get("paper"):
        p = d["paper"]
        lines += ["### 模擬帳戶", f"- 總資產 {p['total']:,} 元（今日 {p['change']:+,}，累計 {p['return'] * 100:+.2f}%）", ""]
    if d.get("news"):
        lines.append("### 車壇頭條")
        lines += [f"- [{n['title']}]({n['link']})（{n['source']}）" for n in d["news"]]
        lines.append("")
    lines.append(f"_由 Vault Agent 於 {d['generated'][11:16]} 整理_")
    return "\n".join(lines) + "\n"


def write_daily_note(d: dict) -> str:
    """Put the brief into today's daily note, replacing only the 「## 今日簡報」 section."""
    rel = f"Daily/{d['date']}.md"
    p = vault.VAULT / rel
    body = markdown(d)
    if not p.exists():
        vault.create_note(rel, f"# {d['date']}\n\n{body}", tags=["daily"], note_type="daily")
        return rel
    text = p.read_text(encoding="utf-8")
    m = re.search(rf"(?m)^{re.escape(SECTION)}\s*$", text)
    if m:
        nxt = re.search(r"(?m)^## (?!#)", text[m.end():])
        end = m.end() + nxt.start() if nxt else len(text)
        text = text[:m.start()] + body + ("\n" if nxt else "") + text[end:]
    else:
        text = text.rstrip("\n") + "\n\n" + body
    p.write_text(text, encoding="utf-8")
    return rel
