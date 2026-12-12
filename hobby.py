"""車庫 and 酒窖: encyclopedias of cars and drinks, a car comparison table, and car news.

Entries come from Wikipedia: the English article's infobox (structured specs) and summary, plus the Chinese
article's summary in Taiwan variant when one exists. Content is CC BY-SA; the page shows the source links.
Each domain has a browsable catalog of English article titles (with Chinese labels); search goes to Wikipedia.
Car news is read from RSS feeds; an article can be summarized by AI into AI/來源摘要/車壇/.
"""

import html
import json
import re
import subprocess
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime
from email.utils import parsedate_to_datetime
from pathlib import Path

import server as vault

DIR = Path(__file__).parent / "data" / "hobby"
STATE = DIR / "state.json"
UA = "VaultAgent/0.1 (personal, non-commercial knowledge dashboard; low request volume)"

CATALOG = {
    "car": {
        "台灣熱銷": [("Toyota Corolla Cross", "Corolla Cross"), ("Toyota RAV4", "RAV4"), ("Honda CR-V", "CR-V"), ("Toyota Yaris Cross", "Yaris Cross"),
                  ("Honda HR-V", "HR-V"), ("Mazda CX-5", "CX-5"), ("Ford Kuga", "Kuga"), ("Lexus NX", "Lexus NX"), ("Toyota Camry", "Camry"),
                  ("Toyota Corolla", "Corolla"), ("Nissan Kicks", "Kicks"), ("Mitsubishi Outlander", "Outlander")],
        "電動車": [("Tesla Model 3", "Model 3"), ("Tesla Model Y", "Model Y"), ("Hyundai Ioniq 5", "Ioniq 5"), ("Kia EV6", "EV6"),
                ("Porsche Taycan", "Taycan"), ("BMW i4", "i4"), ("Volvo EX30", "EX30"), ("BYD Seal", "BYD Seal"), ("Xiaomi SU7", "小米 SU7"),
                ("Mercedes-Benz EQE", "EQE")],
        "性能跑車": [("Porsche 911", "911"), ("Toyota GR86", "GR86"), ("Mazda MX-5", "MX-5"), ("BMW M3", "M3"), ("Nissan GT-R", "GT-R"),
                 ("Chevrolet Corvette (C8)", "Corvette C8"), ("Honda Civic Type R", "Civic Type R"), ("Ferrari 296 GTB", "296 GTB"),
                 ("Lamborghini Revuelto", "Revuelto")],
        "豪華車": [("Mercedes-Benz S-Class", "S-Class"), ("BMW 5 Series", "5 系列"), ("Lexus LS", "LS"), ("Audi A6", "A6"),
                ("Porsche Cayenne", "Cayenne"), ("Range Rover", "Range Rover"), ("Volvo XC90", "XC90")],
        "經典名車": [("Volkswagen Beetle", "金龜車"), ("Mini (Mark I)", "Mini"), ("Ford Model T", "Model T"), ("Toyota AE86", "AE86"),
                 ("Porsche 959", "959"), ("Ferrari F40", "F40"), ("McLaren F1", "McLaren F1"), ("Mercedes-Benz 300 SL", "300 SL"),
                 ("Lancia Stratos", "Stratos"), ("Nissan S30", "Fairlady Z（S30）")],
    },
    "drink": {
        "紅葡萄品種": [("Cabernet Sauvignon", "卡本內蘇維濃"), ("Merlot", "梅洛"), ("Pinot noir", "黑皮諾"), ("Syrah", "希哈"),
                   ("Grenache", "格那希"), ("Nebbiolo", "內比歐露"), ("Sangiovese", "山吉歐維榭"), ("Tempranillo", "田帕尼優"),
                   ("Malbec", "馬爾貝克"), ("Zinfandel", "金芬黛")],
        "白葡萄品種": [("Chardonnay", "夏多內"), ("Sauvignon blanc", "白蘇維濃"), ("Riesling", "麗絲玲"), ("Chenin blanc", "白梢楠"),
                   ("Gewürztraminer", "格烏茲塔明那"), ("Pinot gris", "灰皮諾"), ("Viognier", "維歐尼耶"), ("Sémillon", "榭密雍")],
        "經典產區": [("Bordeaux wine", "波爾多"), ("Burgundy wine", "勃艮第"), ("Champagne (wine)", "香檳"), ("Rhône wine", "隆河"),
                 ("Barolo", "巴羅洛"), ("Rioja (wine)", "利奧哈"), ("Napa Valley AVA", "納帕谷"), ("Mosel (wine region)", "摩塞爾"),
                 ("Tokaji", "托卡伊"), ("Port wine", "波特酒")],
        "蘇格蘭威士忌": [("The Macallan distillery", "麥卡倫"), ("Glenfiddich distillery", "格蘭菲迪"), ("Lagavulin distillery", "樂加維林"),
                    ("Laphroaig distillery", "拉弗格"), ("Ardbeg distillery", "雅柏"), ("The Glenlivet distillery", "格蘭利威"),
                    ("Talisker distillery", "泰斯卡"), ("Highland Park distillery", "高原騎士"), ("Springbank distillery", "雲頂")],
        "台日與世界威士忌": [("Kavalan distillery", "噶瑪蘭"), ("Yamazaki distillery", "山崎"), ("Hakushu distillery", "白州"),
                      ("Yoichi distillery", "余市"), ("Jack Daniel's", "傑克丹尼"), ("Maker's Mark", "美格"),
                      ("Buffalo Trace distillery", "水牛足跡"), ("Redbreast (whiskey)", "紅馥")],
        "清酒與烈酒": [("Sake", "清酒"), ("Shōchū", "燒酎"), ("Kaoliang liquor", "高粱酒"), ("Baijiu", "白酒"), ("Cognac", "干邑"),
                   ("Rum", "蘭姆酒"), ("Gin", "琴酒"), ("Tequila", "龍舌蘭"), ("Mezcal", "梅斯卡爾")],
        "啤酒風格": [("India pale ale", "IPA"), ("Stout", "司陶特"), ("Pilsner", "皮爾森"), ("Weissbier", "小麥啤酒"),
                 ("Lambic", "蘭比克"), ("Saison", "季節啤酒"), ("Porter (beer)", "波特啤酒")],
    },
}

LABELS = {  # Wikipedia infobox labels → 中文
    "Manufacturer": "製造商", "Production": "生產年份", "Model years": "車型年份", "Assembly": "組裝地", "Designer": "設計師",
    "Class": "級距", "Body style": "車身型式", "Layout": "驅動配置", "Platform": "平台", "Related": "相關車型", "Engine": "引擎",
    "Electric motor": "電動馬達", "Power output": "最大輸出", "Transmission": "變速箱", "Hybrid drivetrain": "混合動力系統",
    "Battery": "電池", "Electric range": "純電續航", "Range": "續航", "Plug-in charging": "充電", "Wheelbase": "軸距", "Length": "車長",
    "Width": "車寬", "Height": "車高", "Kerb weight": "車重", "Curb weight": "車重", "Predecessor": "前代", "Successor": "後繼",
    "Also called": "別名", "Top speed": "極速", "Drag coefficient": "風阻係數",
    "Species": "物種", "Origin": "原產地", "Notable regions": "著名產區", "Notable wines": "著名酒款", "Color of berry skin": "果皮顏色",
    "Hazards": "栽培風險", "Ideal soil": "適合土壤", "Pedigree parent 1": "親本 1", "Pedigree parent 2": "親本 2",
    "Location": "位置", "Owner": "擁有者", "Founded": "創立", "Founder": "創辦人", "Status": "狀態", "Water source": "水源",
    "No. of stills": "蒸餾器數量", "Capacity": "年產能", "Type": "類型", "Country of origin": "原產國", "Alcohol by volume": "酒精濃度",
    "Introduced": "問世", "Ingredients": "原料", "Region": "產區", "Year established": "建立年份", "Climate region": "氣候",
    "Soil conditions": "土壤", "Grapes produced": "葡萄品種", "Varietals produced": "品種", "Total area": "面積", "Country": "國家",
    "Proof (US)": "酒精度（美制 proof）", "Colour": "顏色", "Color": "顏色", "Flavour": "風味", "Flavor": "風味", "Website": "網站",
    "Mash bill": "穀物配方", "Age(s)": "年份", "Cask type(s)": "橡木桶", "Region: Speyside": "產區：斯佩賽",
}
COMPARE_FIELDS = ["製造商", "生產年份", "級距", "車身型式", "驅動配置", "引擎", "電動馬達", "最大輸出", "變速箱", "電池", "純電續航",
                  "軸距", "車長", "車寬", "車高", "車重"]


def _get(url: str, headers: dict | None = None, timeout: int = 20) -> bytes:
    cmd = ["curl", "-sfL", "-m", str(timeout), "-A", UA]
    for k, v in (headers or {}).items():
        cmd += ["-H", f"{k}: {v}"]
    r = subprocess.run(cmd + [url], capture_output=True)
    return r.stdout or b""


def _json(url: str, headers: dict | None = None) -> dict:
    for attempt in range(3):  # Wikipedia throttles bursts; back off and retry
        raw = _get(url, headers)
        if raw:
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return {}
        time.sleep(1.5 * (attempt + 1))
    return {}


def _strip(fragment: str) -> str:
    t = re.sub(r"(?is)<sup[^>]*class=\"[^\"]*reference[^\"]*\"[^>]*>.*?</sup>", "", fragment)
    t = re.sub(r"(?is)<(style|script)[^>]*>.*?</\1>", "", t)
    t = re.sub(r"(?i)<br\s*/?>|</li>|</p>", "; ", t)
    t = html.unescape(re.sub(r"<[^>]+>", "", t))
    t = re.sub(r"\[\d+\]|\[[a-z]\]|\[citation needed\]", "", t)
    t = re.sub(r"\s*;\s*(;\s*)+", "; ", re.sub(r"[ \t\xa0​]+", " ", t))
    return t.strip(" ;\n")


def _infobox(title: str) -> tuple[str, list[dict], str, bool]:
    """(resolved title, [{label, value}], Chinese article title, ok) from one parse call on the English article."""
    j = _json("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "parse", "page": title, "prop": "text|langlinks", "section": 0, "redirects": 1, "format": "json", "formatversion": 2}))
    if not j:
        return title, [], "", False
    p = j.get("parse") or {}
    text = p.get("text") or ""
    m = re.search(r'(?is)<table class="[^"]*infobox[^"]*".*?</table>', text)
    rows = []
    if m:
        for th, td in re.findall(r'(?is)<th[^>]*class="[^"]*infobox-label[^"]*"[^>]*>(.*?)</th>\s*<td[^>]*class="[^"]*infobox-data[^"]*"[^>]*>(.*?)</td>', m.group(0)):
            label, value = _strip(th), _strip(td)
            if label and value and len(value) < 600:
                rows.append({"key": label, "label": LABELS.get(label, label), "value": value})
    zh_title = next((l.get("title", "") for l in p.get("langlinks") or [] if l.get("lang") == "zh"), "")
    return p.get("title") or title, rows, zh_title, bool(p)


def entry(title: str) -> dict:
    """One encyclopedia entry (cached for 30 days). Three requests: parse (infobox + langlinks), English summary, Chinese summary."""
    DIR.mkdir(parents=True, exist_ok=True)
    cache = DIR / "wiki"
    cache.mkdir(exist_ok=True)
    f = cache / (re.sub(r"[^\w.-]+", "_", title)[:120] + ".json")
    if f.exists() and time.time() - f.stat().st_mtime < 30 * 86400:
        return _display(json.loads(f.read_text(encoding="utf-8")))
    resolved, rows, zh_title, ok = _infobox(title)
    if not ok:
        raise ValueError("維基百科暫時限制請求次數，請過一會兒再試")
    en = _json("https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(resolved.replace(" ", "_")))
    if not en.get("title"):
        raise ValueError(f"維基百科找不到「{title}」，或暫時限制請求，請稍後再試")
    zh = {}
    if zh_title:
        zh = _json("https://zh.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(zh_title.replace(" ", "_")), {"Accept-Language": "zh-tw"})
    complete = not zh_title or bool(zh.get("title"))  # a throttled lookup isn't "no Chinese article"
    data = {
        "title": en["title"], "zh_title": zh.get("title") or "", "description": en.get("description", ""),
        "summary_en": en.get("extract", ""), "summary_zh": zh.get("extract", ""),
        "image": (en.get("originalimage") or en.get("thumbnail") or {}).get("source", ""),
        "thumb": (en.get("thumbnail") or {}).get("source", ""),
        "url": (en.get("content_urls") or {}).get("desktop", {}).get("page", ""),
        "zh_url": (zh.get("content_urls") or {}).get("desktop", {}).get("page", "") if zh else "",
        "infobox": rows,
    }
    if complete:
        f.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return _display(data)


def _display(data: dict) -> dict:
    """Originals can be many megabytes; an 800px rendition of the thumbnail loads fast and looks the same."""
    t = data.get("thumb") or ""
    if re.search(r"/\d+px-", t):
        data = {**data, "image": re.sub(r"/\d+px-", "/800px-", t)}
    return data


def thumbs(titles: list[str]) -> dict[str, dict]:
    """Card images and one-line descriptions for up to 50 titles in one API call (cached a week)."""
    DIR.mkdir(parents=True, exist_ok=True)
    f = DIR / "thumbs.json"
    try:
        cache = json.loads(f.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        cache = {}
    now = time.time()
    need = [t for t in titles[:50] if t not in cache or now - cache[t].get("at", 0) > 7 * 86400]
    if need:
        j = _json("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
            {"action": "query", "titles": "|".join(need), "prop": "pageimages|description", "piprop": "thumbnail",
             "pithumbsize": 400, "redirects": 1, "format": "json", "formatversion": 2}))
        q = j.get("query") or {}
        back = {r["to"]: r["from"] for r in q.get("redirects", [])} | {n["to"]: n["from"] for n in q.get("normalized", [])}
        for p in q.get("pages", []):
            asked = back.get(p.get("title"), p.get("title"))
            asked = back.get(asked, asked)
            if p.get("missing"):
                continue
            cache[asked] = {"title": p["title"], "thumb": (p.get("thumbnail") or {}).get("source", ""),
                            "description": p.get("description", ""), "at": now}
        f.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return {t: cache[t] for t in titles if t in cache}


def search(q: str) -> list[dict]:
    q = q.strip()
    if not q:
        return []
    cjk = re.search(r"[一-鿿]", q)
    lang = "zh" if cjk else "en"
    j = _json(f"https://{lang}.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
        {"action": "query", "list": "search", "srsearch": q, "srlimit": 10, "format": "json", "formatversion": 2}))
    hits = [h["title"] for h in (j.get("query") or {}).get("search", [])]
    if lang == "en":
        return [{"title": t, "label": t} for t in hits]
    out = []  # Chinese hits: map to the English article (it carries the infobox)
    for t in hits[:8]:
        ll = _json("https://zh.wikipedia.org/w/api.php?" + urllib.parse.urlencode(
            {"action": "query", "titles": t, "prop": "langlinks", "lllang": "en", "format": "json", "formatversion": 2, "redirects": 1}))
        pages = (ll.get("query") or {}).get("pages") or [{}]
        en = ((pages[0].get("langlinks") or [{}])[0]).get("title")
        if en:  # zh.wikipedia titles are often Simplified; the English title is the unambiguous label
            out.append({"title": en, "label": en})
    return out


# ── state: comparison list and saved entries ─────────────────────

def _state() -> dict:
    try:
        s = json.loads(STATE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        s = {}
    s.setdefault("compare", [])
    s.setdefault("saved", {"car": [], "drink": []})
    s.setdefault("news_summaries", {})
    return s


def _save(s: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")


def toggle(domain: str, kind: str, title: str) -> dict:
    s = _state()
    lst = s["compare"] if kind == "compare" else s["saved"].setdefault(domain, [])
    if title in lst:
        lst.remove(title)
    else:
        if kind == "compare" and len(lst) >= 4:
            raise ValueError("最多同時比較 4 台車")
        lst.append(title)
    _save(s)
    return view(domain)


def compare() -> dict:
    s = _state()
    cars = [entry(t) for t in s["compare"]]
    fields = [f for f in COMPARE_FIELDS if any(r["label"] == f for c in cars for r in c["infobox"])]
    rows = []
    for f in fields:
        rows.append({"label": f, "values": [next((r["value"] for r in c["infobox"] if r["label"] == f), "") for c in cars]})
    return {"cars": [{"title": c["title"], "zh_title": c["zh_title"], "thumb": c["thumb"], "url": c["url"]} for c in cars], "rows": rows}


def view(domain: str) -> dict:
    if domain not in CATALOG:
        raise ValueError("未知的分類")
    s = _state()
    return {"groups": [{"name": g, "items": [{"title": t, "label": lb} for t, lb in items]} for g, items in CATALOG[domain].items()],
            "saved": s["saved"].get(domain, []), "compare": s["compare"] if domain == "car" else []}


# ── car news ─────────────────────────────────────────────────────

FEEDS = [
    ("Google 新聞：新車", "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": "新車 車型", "hl": "zh-TW", "gl": "TW", "ceid": "TW:zh-Hant"}), "zh"),
    ("Google 新聞：電動車", "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": "電動車 新車", "hl": "zh-TW", "gl": "TW", "ceid": "TW:zh-Hant"}), "zh"),
    ("Carscoops", "https://www.carscoops.com/feed/", "en"),
    ("Motor1", "https://www.motor1.com/rss/news/all/", "en"),
    ("The Drive", "https://www.thedrive.com/feed", "en"),
]


def news() -> list[dict]:
    DIR.mkdir(parents=True, exist_ok=True)
    f = DIR / "news.json"
    if f.exists() and time.time() - f.stat().st_mtime < 3600:
        items = json.loads(f.read_text(encoding="utf-8"))
    else:
        items = []
        for name, url, lang in FEEDS:
            raw = _get(url, timeout=25)
            try:
                root = ET.fromstring(raw)
            except ET.ParseError:
                continue
            for it in root.iter("item"):
                title = (it.findtext("title") or "").strip()
                link = (it.findtext("link") or "").strip()
                if not title or not link:
                    continue
                try:
                    when = parsedate_to_datetime(it.findtext("pubDate") or "").astimezone().isoformat(timespec="minutes")
                except (TypeError, ValueError):
                    when = ""
                desc = _strip(it.findtext("description") or "")[:240]
                src = (it.find("source").text if it.find("source") is not None else "") or name
                if src and title.endswith(f" - {src}"):
                    title = title[: -len(src) - 3]
                items.append({"title": title, "link": link, "date": when, "source": src, "feed": name, "lang": lang,
                              "desc": "" if desc.startswith(title[:20]) else desc})
        seen, uniq = set(), []
        for x in sorted(items, key=lambda x: x["date"], reverse=True):
            k = re.sub(r"\W+", "", x["title"].lower())[:40]
            if k not in seen:
                seen.add(k)
                uniq.append(x)
        items = uniq[:120]
        f.write_text(json.dumps(items, ensure_ascii=False), encoding="utf-8")
    sums = _state()["news_summaries"]
    return [{**x, "summary": sums.get(x["link"])} for x in items]


NEWS_PROMPT = """你是汽車編輯。下面是一篇車壇新聞的原文。不要使用任何工具。用繁體中文（台灣用語）寫 Markdown 摘要：
- **一句話重點**
- **重點**：3–5 點，保留原文裡的具體數字（馬力、價格、續航、上市時間…），不要自己推算或補充原文沒有的資訊
- **對台灣市場的意義**：只有原文提到台灣或亞洲市場時才寫，否則省略這段
標題：{title}
來源：{source}

原文：
{text}"""


async def summarize_news(link: str) -> dict:
    import agents
    import hardknow
    item = next((x for x in news() if x["link"] == link), None)
    if not item:
        raise ValueError("找不到這則新聞")
    page = hardknow.page_text(link, 12000)
    text = page if len(page) > 300 else item["desc"]
    if len(text) < 80:
        raise ValueError("讀不到這篇新聞的內文（可能需要在瀏覽器開啟）")
    out, err = "", None
    async for evt in agents.run_agent("claude", NEWS_PROMPT.format(title=item["title"], source=item["source"], text=text), model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            out, err = evt["text"] or out, evt["error"]
    if not out:
        raise RuntimeError(err or "AI 沒有回應")
    safe = re.sub(r'[\\/:*?"<>|]', "-", item["title"])[:70]
    path = f"AI/來源摘要/車壇/{safe}.md"
    try:
        vault.create_note(path, f"# {item['title']}\n\n> 來源：[{item['source']}]({link})\n\n{out.strip()}\n",
                          tags=["車壇"], note_type="source-summary", source=link)
    except Exception:  # noqa: BLE001 — already filed
        pass
    s = _state()
    s["news_summaries"][link] = {"text": out.strip(), "note": path, "at": datetime.now().isoformat(timespec="minutes")}
    _save(s)
    return s["news_summaries"][link]
