"""企業: company research from primary sources.

Taiwan (上市 TWSE / 上櫃 TPEx): the exchanges' official open data — company profile, monthly revenue, quarterly
income statement and balance sheet, dividends, material announcements (重大訊息) — plus doc.twse.com.tw's
electronic documents (annual reports, financial reports). The open data only carries the latest period, so every
fetch is also merged into data/company/history.json: revenue and statement history builds up from the first look on.
MOPS (公開資訊觀測站) blocks scripted access, so it's only offered as links the user opens in their browser.

US: SEC EDGAR — the filings list (10-K, 10-Q, 8-K, 20-F, proxy, insider forms) and XBRL company facts for annual
financials. Reading a filing's text (for an AI summary) needs SEC's required User-Agent with a contact address;
that's the user's own setting (`sec_contact`) and is only sent to sec.gov.

AI summaries of announcements and filings are filed under AI/來源摘要/企業/<公司>/ with the source link.
"""

import html
import json
import re
import subprocess
import time
import urllib.parse
from datetime import date, datetime
from pathlib import Path

import server as vault

DIR = Path(__file__).parent / "data" / "company"
HIST = DIR / "history.json"
SETTINGS = DIR / "settings.json"
UA = "VaultAgent personal-research-tool"
TWSE = "https://openapi.twse.com.tw/v1/opendata/"
TPEX = "https://www.tpex.org.tw/openapi/v1/"
INDUSTRIES = ["ci", "basi", "bd", "fh", "ins", "mim"]  # 一般業、金融、證券期貨、金控、保險、異業
INDUSTRY_NAMES = {
    "01": "水泥", "02": "食品", "03": "塑膠", "04": "紡織纖維", "05": "電機機械", "06": "電器電纜", "08": "玻璃陶瓷", "09": "造紙",
    "10": "鋼鐵", "11": "橡膠", "12": "汽車", "14": "建材營造", "15": "航運", "16": "觀光餐旅", "17": "金融保險", "18": "貿易百貨",
    "19": "綜合", "20": "其他", "21": "化學", "22": "生技醫療", "23": "油電燃氣", "24": "半導體", "25": "電腦及週邊設備", "26": "光電",
    "27": "通信網路", "28": "電子零組件", "29": "電子通路", "30": "資訊服務", "31": "其他電子", "32": "文化創意", "33": "農業科技",
    "34": "電子商務", "35": "綠能環保", "36": "數位雲端", "37": "運動休閒", "38": "居家生活", "80": "管理股票", "91": "存託憑證",
}


# ── fetching ─────────────────────────────────────────────────────

def _curl(url: str, ua: str = UA, timeout: int = 40) -> bytes:
    r = subprocess.run(["curl", "-sfL", "-m", str(timeout), "-A", ua, url], capture_output=True)
    return r.stdout or b""


def _json(url: str, ua: str = UA) -> object:
    try:
        return json.loads(_curl(url, ua) or b"null")
    except json.JSONDecodeError:
        return None


def _cached(name: str, url: str, hours: float = 12) -> list[dict]:
    DIR.mkdir(parents=True, exist_ok=True)
    f = DIR / f"{name}.json"
    if f.exists() and time.time() - f.stat().st_mtime < hours * 3600:
        return json.loads(f.read_text(encoding="utf-8"))
    data = _json(url)
    if not isinstance(data, list):
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    f.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


def _code(row: dict) -> str:
    return str(row.get("公司代號") or row.get("SecuritiesCompanyCode") or "").strip()


def _num(v) -> float | None:
    try:
        s = str(v).replace(",", "").strip()
        return float(s) if s not in ("", "-", "--") else None
    except ValueError:
        return None


def _roc(d: str) -> str:
    """'1151023' → '2026-10-23'."""
    d = str(d).strip()
    if re.fullmatch(r"\d{6,7}", d):
        y, m, dd = int(d[:-4]) + 1911, d[-4:-2], d[-2:]
        return f"{y}-{m}-{dd}"
    if re.fullmatch(r"\d{8}", d):
        return f"{d[:4]}-{d[4:6]}-{d[6:]}"
    return d


# ── history (the open data is only the latest period) ────────────

def _hist() -> dict:
    try:
        h = json.loads(HIST.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        h = {}
    for k in ("revenue", "income", "balance", "news"):
        h.setdefault(k, {})
    return h


def _save_hist(h: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    HIST.write_text(json.dumps(h, ensure_ascii=False), encoding="utf-8")


def _absorb(h: dict, kind: str, rows: list[dict]) -> None:
    for r in rows:
        c = _code(r)
        if not c:
            continue
        if kind == "revenue":
            h["revenue"].setdefault(c, {})[str(r.get("資料年月"))] = {
                "month": r.get("資料年月"), "rev": _num(r.get("營業收入-當月營收")), "last_year": _num(r.get("營業收入-去年當月營收")),
                "mom": _num(r.get("營業收入-上月比較增減(%)")), "yoy": _num(r.get("營業收入-去年同月增減(%)")),
                "ytd": _num(r.get("累計營業收入-當月累計營收")), "ytd_yoy": _num(r.get("累計營業收入-前期比較增減(%)")),
                "note": (r.get("備註") or "").strip()}
        elif kind in ("income", "balance"):
            y, s = r.get("年度") or r.get("Year"), r.get("季別") or r.get("Season")
            h[kind].setdefault(c, {})[f"{y}Q{s}"] = {k: v for k, v in r.items() if v not in ("", None)}
        elif kind == "news":
            title = re.sub(r"\s*[\r\n]+\s*", "", (r.get("主旨") or r.get("主旨 ") or "").strip())  # titles wrap at fixed widths
            item = {"date": _roc(r.get("發言日期", "")), "time": r.get("發言時間", ""), "title": title,
                    "clause": r.get("符合條款", ""), "fact_date": _roc(r.get("事實發生日", "")),
                    "body": (r.get("說明") or "").replace("\r\n", "\n").strip()}
            lst = h["news"].setdefault(c, [])
            if not any(x["date"] == item["date"] and x["title"] == item["title"] for x in lst):
                lst.append(item)
                lst.sort(key=lambda x: (x["date"], x["time"]), reverse=True)
                del lst[200:]


def refresh_tw() -> None:
    """Pull the exchanges' latest open data into the history store (cached 12 h per dataset)."""
    h = _hist()
    for kind, ep_l, ep_o in (("revenue", "t187ap05_L", "mopsfin_t187ap05_O"), ("news", "t187ap04_L", "mopsfin_t187ap04_O")):
        _absorb(h, kind, _cached(f"twse_{ep_l}", TWSE + ep_l, 3 if kind == "news" else 12))
        _absorb(h, kind, _cached(f"tpex_{ep_o}", TPEX + ep_o, 3 if kind == "news" else 12))
    for kind, n in (("income", "06"), ("balance", "07")):
        for ind in INDUSTRIES:
            _absorb(h, kind, _cached(f"twse_t187ap{n}_L_{ind}", f"{TWSE}t187ap{n}_L_{ind}"))
            _absorb(h, kind, _cached(f"tpex_t187ap{n}_O_{ind}", f"{TPEX}mopsfin_t187ap{n}_O_{ind}"))
    _save_hist(h)


# ── Taiwan companies ─────────────────────────────────────────────

def _tw_profiles() -> dict[str, tuple[str, dict]]:
    out = {}
    for r in _cached("twse_t187ap03_L", TWSE + "t187ap03_L", 24):
        out[_code(r)] = ("上市", r)
    for r in _cached("tpex_mopsfin_t187ap03_O", TPEX + "mopsfin_t187ap03_O", 24):
        out.setdefault(_code(r), ("上櫃", r))
    return out


def _pick(r: dict, *keys: str) -> str:
    for k in keys:
        v = r.get(k)
        if v not in (None, "", "－ "):
            return str(v).strip()
    return ""


def tw_company(code: str) -> dict:
    profiles = _tw_profiles()
    if code not in profiles:
        raise ValueError(f"找不到台股代號 {code}（目前支援上市、上櫃公司）")
    board, p = profiles[code]
    refresh_tw()
    h = _hist()
    short = _pick(p, "公司簡稱", "CompanyAbbreviation")
    revenue = sorted(h["revenue"].get(code, {}).values(), key=lambda x: str(x["month"]))

    def quarters(kind: str) -> list[dict]:
        rows = h[kind].get(code, {})
        return [{"q": k, **v} for k, v in sorted(rows.items())]

    income = quarters("income")
    balance = quarters("balance")
    margins = []
    for r in income:
        rev = _num(r.get("營業收入"))
        if rev:
            gp = _num(r.get("營業毛利（毛損）淨額") or r.get("營業毛利（毛損）"))
            op = _num(r.get("營業利益（損失）"))
            ni = _num(r.get("本期淨利（淨損）"))
            margins.append({"q": r["q"], "revenue": rev, "gross": gp / rev if gp is not None else None,
                            "operating": op / rev if op is not None else None, "net": ni / rev if ni is not None else None,
                            "eps": _num(r.get("基本每股盈餘（元）")), "net_income": ni})
    dividends = [r for r in _cached("twse_t187ap45_L", TWSE + "t187ap45_L", 24) if _code(r) == code]
    holders = [r.get("大股東名稱") for r in _cached("twse_t187ap02_L", TWSE + "t187ap02_L", 24) if _code(r) == code]
    site = _pick(p, "網址", "WebAddress", "CompanyWebsite")
    roc_year = date.today().year - 1911
    docs = [{"label": f"{y} 年度股東會年報", "url": f"https://doc.twse.com.tw/server-java/t57sb01?step=1&colorchg=1&co_id={code}&year={y - 1}&mtype=F"}
            for y in (roc_year, roc_year - 1, roc_year - 2)] + \
           [{"label": f"{y} 年度財務報告（各季）", "url": f"https://doc.twse.com.tw/server-java/t57sb01?step=1&colorchg=1&co_id={code}&year={y}&mtype=A"}
            for y in (roc_year, roc_year - 1)]
    links = [{"label": "公開資訊觀測站（開啟後輸入代號）", "url": "https://mops.twse.com.tw/mops/"}]
    if site:
        links.insert(0, {"label": "公司官網", "url": site if site.startswith("http") else f"https://{site}"})
    return {
        "market": "tw", "board": board, "code": code, "symbol": f"{code}.{'TW' if board == '上市' else 'TWO'}",
        "name": short, "full_name": _pick(p, "公司名稱", "CompanyName"),
        "profile": {
            "產業": INDUSTRY_NAMES.get(_pick(p, "產業別", "SecuritiesIndustryCode").zfill(2), _pick(p, "產業別", "SecuritiesIndustryCode")), "董事長": _pick(p, "董事長", "Chairman"),
            "總經理": _pick(p, "總經理", "GeneralManager"), "發言人": _pick(p, "發言人", "Spokesman"),
            "成立日期": _roc(_pick(p, "成立日期", "DateOfIncorporation")), "上市櫃日期": _roc(_pick(p, "上市日期", "DateOfListing")),
            "實收資本額": _pick(p, "實收資本額", "Paidin.Capital.NTDollars"), "簽證會計師事務所": _pick(p, "簽證會計師事務所", "AccountingFirm"),
            "地址": _pick(p, "住址", "Address"), "投資人信箱": _pick(p, "電子郵件信箱", "EmailAddress"),
        },
        "revenue": revenue[-36:], "margins": margins[-12:], "balance": balance[-8:], "dividends": dividends[:8],
        "major_holders": holders, "news": h["news"].get(code, [])[:50], "docs": docs, "links": links,
        "history_note": "證交所／櫃買中心的開放資料只提供最新一期；月營收與季報從你第一次查詢起會在這裡累積。",
    }


# ── US companies (SEC EDGAR) ─────────────────────────────────────

def _cik_for(q: str) -> list[dict]:
    j = _json("https://efts.sec.gov/LATEST/search-index?" + urllib.parse.urlencode({"keysTyped": q})) or {}
    out = []
    for hit in (j.get("hits") or {}).get("hits", [])[:8]:
        ent = hit["_source"].get("entity", "")
        m = re.search(r"\(([^)]+)\)\s*$", ent)
        out.append({"cik": hit["_id"], "name": re.sub(r"\s*\([^)]*\)\s*$", "", ent), "ticker": (m.group(1).split(",")[0].strip() if m else "")})
    return out


FORM_GROUPS = {
    "年報季報": ["10-K", "10-K/A", "10-Q", "10-Q/A", "20-F", "20-F/A", "40-F"],
    "重大事件": ["8-K", "8-K/A", "6-K"],
    "股東會": ["DEF 14A", "DEFA14A", "PRE 14A"],
    "發行": ["S-1", "S-3", "F-1", "F-3", "424B2", "424B3", "424B5"],
    "內部人": ["3", "4", "4/A", "5", "144", "SC 13D", "SC 13G", "SC 13G/A", "SC 13D/A"],
}
FORM_NOTE = {
    "10-K": "年度報告", "10-Q": "季度報告", "8-K": "重大事件（含財報新聞稿）", "20-F": "外國公司年報", "6-K": "外國公司臨時報告",
    "40-F": "加拿大公司年報", "DEF 14A": "股東會委託書（高管薪酬、董事選舉）", "4": "內部人持股變動", "144": "內部人擬出售",
    "SC 13G": "持股逾 5%（被動）", "SC 13D": "持股逾 5%（主動）", "S-1": "上市申請", "3": "內部人初次持股", "424B2": "發行說明書",
}

CONCEPTS = {  # label → candidate tags (us-gaap, then ifrs-full)
    "營收": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet", "Revenue"],
    "毛利": ["GrossProfit"],
    "營業利益": ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
    "淨利": ["NetIncomeLoss", "ProfitLoss", "ProfitLossAttributableToOwnersOfParent"],
    "稀釋 EPS": ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"],
    "營業現金流": ["NetCashProvidedByUsedInOperatingActivities", "CashFlowsFromUsedInOperatingActivities"],
    "資本支出": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets",
                 "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"],
    "總資產": ["Assets"],
    "股東權益": ["StockholdersEquity", "EquityAttributableToOwnersOfParent"],
}


def _annual(facts: dict, tags: list[str], instant: bool) -> dict[str, float]:
    merged: dict[str, float] = {}
    for tax in ("us-gaap", "ifrs-full"):
        for tag in tags:
            f = (facts.get(tax) or {}).get(tag)
            if not f:
                continue
            unit = next(iter(f["units"]))
            out: dict[str, float] = {}
            for x in f["units"][unit]:
                if x.get("form") not in ("10-K", "20-F", "40-F", "10-K/A", "20-F/A") or x.get("fp") != "FY":
                    continue
                if not instant:
                    try:
                        days = (date.fromisoformat(x["end"]) - date.fromisoformat(x["start"])).days
                    except (KeyError, ValueError):
                        continue
                    if days < 330 or days > 400:
                        continue
                out[x["end"][:4] + "|" + x["end"]] = x["val"]  # latest filing for a period wins
            by_year: dict[str, float] = {}
            for k in sorted(out):
                by_year[k.split("|")[0]] = out[k]
            for y, v in by_year.items():
                merged.setdefault(y, v)
    return merged


def us_company(cik: str) -> dict:
    cik = str(int(cik)).zfill(10)
    sub = _json(f"https://data.sec.gov/submissions/CIK{cik}.json")
    if not isinstance(sub, dict):
        raise ValueError("SEC 找不到這家公司")
    rec = sub["filings"]["recent"]
    filings = []
    for i in range(len(rec["form"])):
        acc = rec["accessionNumber"][i]
        nodash = acc.replace("-", "")
        base = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}"
        filings.append({"form": rec["form"][i], "date": rec["filingDate"][i], "report_date": rec["reportDate"][i], "acc": acc,
                        "desc": rec["primaryDocDescription"][i] or FORM_NOTE.get(rec["form"][i], ""),
                        "items": rec.get("items", [""] * len(rec["form"]))[i],
                        "url": f"{base}/{rec['primaryDocument'][i]}" if rec["primaryDocument"][i] else f"{base}/{acc}-index.htm",
                        "index": f"{base}/{acc}-index.htm"})
    facts = _json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json") or {}
    facts = facts.get("facts", {}) if isinstance(facts, dict) else {}
    table = {label: _annual(facts, tags, label in ("總資產", "股東權益")) for label, tags in CONCEPTS.items()}
    currency = next((u for tax in ("us-gaap", "ifrs-full") for tag in CONCEPTS["營收"]
                     for u in ((facts.get(tax) or {}).get(tag) or {}).get("units", {})), "USD")
    years = sorted({y for v in table.values() for y in v})[-8:]
    fin = [{"year": y, **{k: table[k].get(y) for k in table}} for y in years]
    for r in fin:
        if r["營收"]:
            r["毛利率"] = r["毛利"] / r["營收"] if r["毛利"] is not None else None
            r["營業利益率"] = r["營業利益"] / r["營收"] if r["營業利益"] is not None else None
            r["淨利率"] = r["淨利"] / r["營收"] if r["淨利"] is not None else None
        if r["營業現金流"] is not None and r["資本支出"] is not None:
            r["自由現金流"] = r["營業現金流"] - r["資本支出"]
    addr = (sub.get("addresses") or {}).get("business") or {}
    tickers = sub.get("tickers") or []
    return {
        "market": "us", "cik": cik, "symbol": tickers[0] if tickers else "", "name": sub.get("name", ""), "full_name": sub.get("name", ""),
        "profile": {"產業（SIC）": sub.get("sicDescription", ""), "交易所": "、".join(sub.get("exchanges") or []),
                    "會計年度結束": f"{sub.get('fiscalYearEnd', '')[:2]}/{sub.get('fiscalYearEnd', '')[2:]}" if sub.get("fiscalYearEnd") else "",
                    "註冊地": sub.get("stateOfIncorporationDescription", ""),
                    "地址": ", ".join(x for x in (addr.get("street1"), addr.get("city"), addr.get("stateOrCountryDescription")) if x),
                    "SEC CIK": cik},
        "filings": filings[:1000], "form_groups": FORM_GROUPS, "form_notes": FORM_NOTE, "financials": fin, "currency": currency,
        "links": [{"label": "SEC EDGAR 全部申報", "url": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik}&owner=include"},
                  *([{"label": "公司官網", "url": sub["website"]}] if sub.get("website") else [])],
    }


# ── search / watchlist / settings ────────────────────────────────

def _settings() -> dict:
    try:
        s = json.loads(SETTINGS.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        s = {}
    s.setdefault("watch", [])
    s.setdefault("sec_contact", "")
    s.setdefault("summaries", {})
    return s


def _save_settings(s: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    SETTINGS.write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")


def search(q: str) -> list[dict]:
    q = q.strip()
    if not q:
        return []
    out = []
    tw = _tw_profiles()
    for code, (board, p) in tw.items():
        short, full = _pick(p, "公司簡稱", "CompanyAbbreviation"), _pick(p, "公司名稱", "CompanyName")
        en = _pick(p, "英文簡稱", "EnglishAbbreviation")
        if q == code or q in short or q in full or (en and q.lower() in en.lower()):
            out.append({"id": f"tw:{code}", "label": f"{code} {short}", "sub": f"台股{board}"})
    out.sort(key=lambda x: (not x["label"].startswith(q), len(x["label"])))
    if re.search(r"[A-Za-z]", q):
        out += [{"id": f"us:{x['cik']}", "label": f"{x['ticker']} {x['name']}".strip(), "sub": "美國 SEC"} for x in _cik_for(q)]
    return out[:15]


def get(cid: str) -> dict:
    kind, _, key = cid.partition(":")
    data = tw_company(key) if kind == "tw" else us_company(key) if kind == "us" else None
    if data is None:
        raise ValueError("未知的公司")
    s = _settings()
    data["id"] = cid
    data["watched"] = cid in [w["id"] for w in s["watch"]]
    data["summaries"] = {k: v for k, v in s["summaries"].items() if k.startswith(cid + "|")}
    data["sec_ready"] = bool(s["sec_contact"])
    return data


def watch(cid: str, label: str, on: bool) -> list[dict]:
    s = _settings()
    s["watch"] = [w for w in s["watch"] if w["id"] != cid] + ([{"id": cid, "label": label}] if on else [])
    _save_settings(s)
    return s["watch"]


def set_contact(contact: str) -> None:
    contact = contact.strip()
    if contact and not re.search(r"\S+@\S+\.\S+", contact):
        raise ValueError("SEC 要求聯絡方式裡有 email，例如：王小明 you@example.com")
    s = _settings()
    s["sec_contact"] = contact
    _save_settings(s)


def view() -> dict:
    s = _settings()
    return {"watch": s["watch"], "sec_ready": bool(s["sec_contact"]), "sec_contact": s["sec_contact"]}


# ── reading primary documents with AI ────────────────────────────

def _text(raw: bytes) -> str:
    t = raw.decode("utf-8", errors="ignore")
    t = re.sub(r"(?is)<(script|style|ix:header)[^>]*>.*?</\1>", " ", t)
    t = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>|</h\d>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    t = re.sub(r"[ \t\xa0]+", " ", t)
    return re.sub(r"\n\s*\n+", "\n\n", t).strip()


def _sec_doc(c: dict, acc: str) -> tuple[str, str, str]:
    """Text of a filing: the main document plus press-release exhibits (EX-99) for 8-K/6-K."""
    s = _settings()
    if not s["sec_contact"]:
        raise ValueError("要讓 AI 讀 SEC 文件，先在設定填 SEC 要求的聯絡方式（名字與 email）")
    ua = f"VaultAgent personal research {s['sec_contact']}"
    f = next((x for x in c["filings"] if x["acc"] == acc), None)
    if not f:
        raise ValueError("找不到這份申報")
    base = f["index"].rsplit("/", 1)[0]
    idx = _json(base + "/index.json", ua) or {}
    items = (idx.get("directory") or {}).get("item", []) if isinstance(idx, dict) else []
    parts = [_text(_curl(f["url"], ua))]
    if f["form"] in ("8-K", "8-K/A", "6-K"):
        for it in items:
            n = it.get("name", "").lower()
            if n.endswith((".htm", ".html")) and ("ex99" in n or "ex-99" in n or "exhibit99" in n):
                parts.append(_text(_curl(f"{base}/{it['name']}", ua)))
    text = "\n\n".join(p for p in parts if p)
    if len(text) < 200:
        raise ValueError("讀不到文件內容（可能是 SEC 暫時拒絕，稍後再試）")
    if f["form"].startswith(("10-K", "20-F", "10-Q")) and len(text) > 60000:
        keep = []
        for pat in (r"item\s*1\.?\s*business", r"item\s*1a\.?\s*risk factors", r"item\s*[27]\.?\s*management.s discussion",
                    r"item\s*5\.?\s*operating and financial review"):
            ms = list(re.finditer(pat, text, re.I))
            if ms:
                start = ms[-1].start() if len(ms) > 1 else ms[0].start()  # skip the table of contents entry
                keep.append(text[start:start + 22000])
        text = "\n\n[…]\n\n".join(keep) if keep else text[:60000]
    return text[:70000], f"{f['form']} {f['date']}", f["url"]


SUMMARY_PROMPT = """你是一位嚴謹的產業研究員。下面是「{company}」的第一手資料：{doc}。不要使用任何工具。
請用繁體中文（台灣用語）寫一份 Markdown 摘要給一位想研究這家公司的讀者：
- **一句話重點**
- **關鍵數字**：列出文件裡的具體數字（營收、成長率、毛利率、指引、金額、日期…），每個數字都要是原文有的，不要推算或編造
- **發生了什麼／說了什麼**：3–6 點
- **值得注意**：風險、變化、管理層語氣、和過去不同的地方（原文沒提到就不要寫）
- **原文摘錄**：1–3 句最關鍵的原文（保留原文語言）
只根據下面的原文，不要加入外部知識。

原文：
{text}"""


async def summarize(cid: str, ref: str) -> dict:
    """ref: a SEC accession number, or 'news:<index>' for a Taiwan 重大訊息."""
    import agents
    c = get(cid)
    if ref.startswith("news:"):
        n = c.get("news", [])
        i = int(ref.split(":", 1)[1])
        if i >= len(n):
            raise ValueError("找不到這則重大訊息")
        item = n[i]
        text, doc, url = f"主旨：{item['title']}\n發言日期：{item['date']}\n符合條款：{item['clause']}\n\n{item['body']}", f"重大訊息 {item['date']}", "https://mops.twse.com.tw/mops/"
        key = f"{cid}|news|{item['date']}|{item['title'][:40]}"
    else:
        text, doc, url = _sec_doc(c, ref)
        key = f"{cid}|{ref}"
    out, err = "", None
    async for evt in agents.run_agent("claude", SUMMARY_PROMPT.format(company=c["name"], doc=doc, text=text), model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            out, err = evt["text"] or out, evt["error"]
    if not out:
        raise RuntimeError(err or "AI 沒有回應")
    safe = re.sub(r'[\\/:*?"<>|]', "-", f"{c['name']}")
    title = re.sub(r'[\\/:*?"<>|]', "-", f"{doc} {c['name']}")[:80]
    path = f"AI/來源摘要/企業/{safe}/{title}.md"
    body = f"# {c['name']}：{doc}\n\n> 第一手資料：[{doc}]({url})\n\n{out.strip()}\n"
    try:
        vault.create_note(path, body, tags=["企業研究", "第一手資料"], note_type="source-summary", source=url)
    except Exception:  # noqa: BLE001 — note already exists: keep the cached summary, don't overwrite
        pass
    s = _settings()
    s["summaries"][key] = {"text": out.strip(), "note": path, "at": datetime.now().isoformat(timespec="minutes"), "url": url, "doc": doc}
    _save_settings(s)
    return s["summaries"][key]
