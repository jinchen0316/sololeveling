"""量化: strategy backtests and a paper-trading account. Simulation only — no real orders, ever.

Prices come from Yahoo Finance's public chart API (daily bars, dividend/split-adjusted) through curl, cached in
data/quant/. Taiwan stocks use their Yahoo symbols (2330.TW, 6488.TWO); a bare 4–6 digit code is resolved to one.

Backtests are long-only and avoid look-ahead: a signal computed on a bar's close is filled at the next bar's
open, with the market's fees (Taiwan: 0.1425% each way + 0.3% tax on sells) plus slippage.

The paper account holds virtual TWD. Market orders fill at the latest quote; foreign assets convert through USD/TWD.
"""

import json
import math
import re
import subprocess
import time
import urllib.parse
import uuid
from datetime import date, datetime, timezone
from pathlib import Path

DIR = Path(__file__).parent / "data" / "quant"
STATE = DIR / "state.json"
START_CASH = 1_000_000
UA = "Mozilla/5.0 (personal dashboard)"

POPULAR = [  # quick picks and Chinese-name search
    ("2330.TW", "台積電"), ("2317.TW", "鴻海"), ("2454.TW", "聯發科"), ("2308.TW", "台達電"), ("2382.TW", "廣達"),
    ("2412.TW", "中華電"), ("2881.TW", "富邦金"), ("2882.TW", "國泰金"), ("2603.TW", "長榮"), ("0050.TW", "元大台灣50"),
    ("0056.TW", "元大高股息"), ("00878.TW", "國泰永續高股息"), ("006208.TW", "富邦台50"),
    ("SPY", "S&P 500 ETF"), ("QQQ", "Nasdaq 100 ETF"), ("AAPL", "Apple"), ("NVDA", "NVIDIA"), ("MSFT", "Microsoft"),
    ("TSM", "台積電 ADR"), ("TSLA", "Tesla"), ("BTC-USD", "比特幣"), ("ETH-USD", "以太幣"),
]
NAMES = dict(POPULAR)


# ── data ─────────────────────────────────────────────────────────

def _get(url: str, timeout: int = 20) -> dict:
    r = subprocess.run(["curl", "-sf", "-m", str(timeout), "-A", UA, url], capture_output=True)
    try:
        return json.loads(r.stdout or b"{}")
    except json.JSONDecodeError:
        return {}


def _chart(symbol: str, rng: str) -> dict | None:
    j = _get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}?"
             + urllib.parse.urlencode({"range": rng, "interval": "1d", "events": "div,split"}))
    res = (j.get("chart") or {}).get("result") or []
    return res[0] if res else None


def resolve(symbol: str) -> str:
    """'2330' → '2330.TW' (or .TWO for OTC stocks); everything else upper-cased as typed."""
    s = symbol.strip().upper()
    if re.fullmatch(r"\d{4,6}[A-Z]?", s):
        for suffix in (".TW", ".TWO"):
            if _chart(s + suffix, "5d"):
                return s + suffix
        raise ValueError(f"找不到台股代號 {s}")
    if not s:
        raise ValueError("請輸入代號")
    return s


def market(symbol: str) -> str:
    if symbol.endswith((".TW", ".TWO")):
        return "tw"
    if symbol.endswith("-USD"):
        return "crypto"
    return "us"


FEES = {  # buy fee, sell fee, sell tax, default slippage
    "tw": (0.001425, 0.001425, 0.003, 0.0005),
    "us": (0.0, 0.0, 0.0, 0.0005),
    "crypto": (0.001, 0.001, 0.0, 0.0010),
}


def bars(symbol: str, rng: str = "10y") -> dict:
    """Daily bars, adjusted for dividends and splits. Cached for 6 hours."""
    DIR.mkdir(parents=True, exist_ok=True)
    cache = DIR / f"bars_{re.sub(r'[^A-Za-z0-9.-]', '_', symbol)}_{rng}.json"
    if cache.exists() and time.time() - cache.stat().st_mtime < 6 * 3600:
        return json.loads(cache.read_text(encoding="utf-8"))
    r = _chart(symbol, rng)
    if not r or not r.get("timestamp"):
        raise ValueError(f"抓不到 {symbol} 的價格資料")
    q = r["indicators"]["quote"][0]
    adj = ((r["indicators"].get("adjclose") or [{}])[0].get("adjclose")) or q["close"]
    out = []
    for i, ts in enumerate(r["timestamp"]):
        o, h, l, c, a = q["open"][i], q["high"][i], q["low"][i], q["close"][i], adj[i]
        if None in (o, h, l, c, a) or c <= 0:
            continue
        f = a / c  # scale the whole bar so dividends don't show up as price drops
        out.append({"t": datetime.fromtimestamp(ts, timezone.utc).date().isoformat(),
                    "o": round(o * f, 4), "h": round(h * f, 4), "l": round(l * f, 4), "c": round(a, 4), "v": q["volume"][i] or 0})
    dedup = {b["t"]: b for b in out}  # Yahoo sometimes repeats today's bar
    m = r["meta"]
    data = {"symbol": symbol, "name": NAMES.get(symbol) or m.get("longName") or m.get("shortName") or symbol,
            "currency": m.get("currency", ""), "bars": [dedup[k] for k in sorted(dedup)]}
    cache.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data


_quotes: dict[str, tuple[float, dict]] = {}


def quote(symbol: str) -> dict:
    hit = _quotes.get(symbol)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    r = _chart(symbol, "5d")
    if not r:
        raise ValueError(f"抓不到 {symbol} 的報價")
    m = r["meta"]
    closes = [c for c in r["indicators"]["quote"][0]["close"] if c]
    prev = closes[-2] if len(closes) > 1 else m.get("chartPreviousClose")
    q = {"symbol": symbol, "name": NAMES.get(symbol) or m.get("longName") or m.get("shortName") or symbol,
         "price": m.get("regularMarketPrice") or closes[-1], "prev": prev, "currency": m.get("currency", ""),
         "time": datetime.fromtimestamp(m.get("regularMarketTime") or time.time()).isoformat(timespec="minutes")}
    _quotes[symbol] = (time.time(), q)
    return q


def fx(currency: str) -> float:
    """How many TWD one unit of `currency` is worth."""
    if currency in ("TWD", ""):
        return 1.0
    return float(quote(f"{currency}TWD=X" if currency != "USD" else "TWD=X")["price"])


def search(q: str) -> list[dict]:
    q = q.strip()
    if not q:
        return [{"symbol": s, "name": n} for s, n in POPULAR]
    low = q.lower()
    local = [{"symbol": s, "name": n} for s, n in POPULAR if low in s.lower() or q in n]
    if re.fullmatch(r"\d{4,6}[A-Za-z]?", q):
        try:
            s = resolve(q)
            local.insert(0, {"symbol": s, "name": NAMES.get(s) or quote(s)["name"]})
        except ValueError:
            pass
    j = _get("https://query1.finance.yahoo.com/v1/finance/search?" + urllib.parse.urlencode({"q": q, "quotesCount": 8, "newsCount": 0}))
    remote = [{"symbol": x["symbol"], "name": x.get("shortname") or x.get("longname") or x["symbol"]}
              for x in j.get("quotes") or [] if x.get("symbol") and x.get("quoteType") in ("EQUITY", "ETF", "CRYPTOCURRENCY", "INDEX")]
    seen, out = set(), []
    for x in local + remote:
        if x["symbol"] not in seen:
            seen.add(x["symbol"])
            out.append(x)
    return out[:12]


# ── strategies ───────────────────────────────────────────────────

def _sma(xs: list[float], n: int) -> list[float | None]:
    out, s = [], 0.0
    for i, x in enumerate(xs):
        s += x
        if i >= n:
            s -= xs[i - n]
        out.append(s / n if i >= n - 1 else None)
    return out


def _rsi(xs: list[float], n: int) -> list[float | None]:
    out: list[float | None] = [None] * len(xs)
    gain = loss = 0.0
    for i in range(1, len(xs)):
        d = xs[i] - xs[i - 1]
        g, l_ = max(d, 0), max(-d, 0)
        if i <= n:
            gain += g / n
            loss += l_ / n
            if i == n:
                out[i] = 100 - 100 / (1 + gain / loss) if loss else 100
        else:
            gain = (gain * (n - 1) + g) / n
            loss = (loss * (n - 1) + l_) / n
            out[i] = 100 - 100 / (1 + gain / loss) if loss else 100
    return out


def _std(xs: list[float], n: int) -> list[float | None]:
    out: list[float | None] = []
    for i in range(len(xs)):
        if i < n - 1:
            out.append(None)
            continue
        w = xs[i - n + 1:i + 1]
        m = sum(w) / n
        out.append(math.sqrt(sum((x - m) ** 2 for x in w) / n))
    return out


def _hold(entry: list[bool], exit_: list[bool]) -> list[int]:
    pos, out = 0, []
    for e, x in zip(entry, exit_):
        if pos == 0 and e:
            pos = 1
        elif pos == 1 and x:
            pos = 0
        out.append(pos)
    return out


def s_buyhold(c, p):
    return [1] * len(c), {}


def s_sma(c, p):
    f, s = _sma(c, p["fast"]), _sma(c, p["slow"])
    pos = [1 if f[i] is not None and s[i] is not None and f[i] > s[i] else 0 for i in range(len(c))]
    return pos, {f"SMA{p['fast']}": f, f"SMA{p['slow']}": s}


def s_rsi(c, p):
    r = _rsi(c, p["period"])
    pos = _hold([x is not None and x < p["low"] for x in r], [x is not None and x > p["high"] for x in r])
    return pos, {}


def s_boll(c, p):
    m, sd = _sma(c, p["period"]), _std(c, p["period"])
    lower = [None if m[i] is None else m[i] - p["k"] * sd[i] for i in range(len(c))]
    upper = [None if m[i] is None else m[i] + p["k"] * sd[i] for i in range(len(c))]
    pos = _hold([lower[i] is not None and c[i] < lower[i] for i in range(len(c))],
                [m[i] is not None and c[i] > m[i] for i in range(len(c))])
    return pos, {"中軌": m, "上軌": upper, "下軌": lower}


def s_breakout(c, p):
    n, x = p["entry"], p["exit"]
    hi = [None if i < n else max(c[i - n:i]) for i in range(len(c))]
    lo = [None if i < x else min(c[i - x:i]) for i in range(len(c))]
    pos = _hold([hi[i] is not None and c[i] > hi[i] for i in range(len(c))],
                [lo[i] is not None and c[i] < lo[i] for i in range(len(c))])
    return pos, {f"{n}日高": hi, f"{x}日低": lo}


def s_momentum(c, p):
    n = p["lookback"]
    pos = [1 if i >= n and c[i] > c[i - n] else 0 for i in range(len(c))]
    return pos, {}


STRATEGIES = {
    "sma": {"name": "均線交叉", "fn": s_sma,
            "desc": "短均線在長均線之上就持有，跌破就出場。最經典的趨勢跟隨。",
            "params": {"fast": ("短均線（日）", 20, 2, 200), "slow": ("長均線（日）", 60, 5, 400)}},
    "rsi": {"name": "RSI 均值回歸", "fn": s_rsi,
            "desc": "RSI 跌到超賣就買，漲到超買就賣。賭價格會回到平均。",
            "params": {"period": ("RSI 週期", 14, 2, 50), "low": ("買進門檻", 30, 5, 50), "high": ("賣出門檻", 70, 50, 95)}},
    "boll": {"name": "布林通道回歸", "fn": s_boll,
             "desc": "收盤跌破下軌買進，回到中軌賣出。",
             "params": {"period": ("週期（日）", 20, 5, 100), "k": ("標準差倍數", 2, 1, 4)}},
    "breakout": {"name": "通道突破", "fn": s_breakout,
                 "desc": "創 N 日新高買進、跌破 M 日新低賣出（海龜交易法的精神）。",
                 "params": {"entry": ("突破 N 日高", 55, 5, 250), "exit": ("跌破 M 日低", 20, 5, 120)}},
    "momentum": {"name": "動能", "fn": s_momentum,
                 "desc": "現在的價格比 N 天前高就持有，否則空手。",
                 "params": {"lookback": ("回看天數", 120, 5, 400)}},
    "buyhold": {"name": "買進持有", "fn": s_buyhold, "desc": "第一天買進一直抱著。用來當比較基準。", "params": {}},
}


def strategies() -> list[dict]:
    return [{"id": k, "name": v["name"], "desc": v["desc"],
             "params": [{"key": pk, "label": lb, "default": d, "min": lo, "max": hi} for pk, (lb, d, lo, hi) in v["params"].items()]}
            for k, v in STRATEGIES.items()]


# ── backtest ─────────────────────────────────────────────────────

def _run(bs: list[dict], pos: list[int], cash0: float, fees: tuple[float, float, float, float], slip: float):
    """Fill each position change at the next bar's open. Returns equity per bar and closed trades."""
    buy_fee, sell_fee, tax, _ = fees
    cash, qty = cash0, 0.0
    equity, trades, markers = [], [], []
    entry = None
    for i, b in enumerate(bs):
        want = pos[i - 1] if i > 0 else 0  # yesterday's signal, today's open
        if want == 1 and qty == 0:
            px = b["o"] * (1 + slip)
            qty = cash / (px * (1 + buy_fee))
            cash -= qty * px * (1 + buy_fee)
            entry = {"in": b["t"], "in_px": px}
            markers.append({"t": b["t"], "side": "buy", "px": round(px, 4)})
        elif want == 0 and qty > 0:
            px = b["o"] * (1 - slip)
            cash += qty * px * (1 - sell_fee - tax)
            trades.append({**entry, "out": b["t"], "out_px": px,
                           "ret": round((px * (1 - sell_fee - tax)) / (entry["in_px"] * (1 + buy_fee)) - 1, 4),
                           "days": (date.fromisoformat(b["t"]) - date.fromisoformat(entry["in"])).days})
            markers.append({"t": b["t"], "side": "sell", "px": round(px, 4)})
            qty, entry = 0.0, None
        equity.append(cash + qty * b["c"])
    if entry:  # still holding at the end: mark the open trade at the last close
        last = bs[-1]
        trades.append({**entry, "out": None, "out_px": last["c"],
                       "ret": round(last["c"] * (1 - sell_fee - tax) / (entry["in_px"] * (1 + buy_fee)) - 1, 4),
                       "days": (date.fromisoformat(last["t"]) - date.fromisoformat(entry["in"])).days})
    return equity, trades, markers


def _metrics(bs: list[dict], equity: list[float], trades: list[dict], pos: list[int], per_year: int) -> dict:
    e0, e1 = equity[0], equity[-1]
    years = max((date.fromisoformat(bs[-1]["t"]) - date.fromisoformat(bs[0]["t"])).days / 365.25, 1 / 365)
    rets = [equity[i] / equity[i - 1] - 1 for i in range(1, len(equity)) if equity[i - 1] > 0]
    mean = sum(rets) / len(rets) if rets else 0
    sd = math.sqrt(sum((r - mean) ** 2 for r in rets) / len(rets)) if rets else 0
    peak, mdd = equity[0], 0.0
    for x in equity:
        peak = max(peak, x)
        mdd = min(mdd, x / peak - 1)
    closed = [t for t in trades if t["out"]]
    wins = [t for t in closed if t["ret"] > 0]
    return {"total": round(e1 / e0 - 1, 4), "cagr": round((e1 / e0) ** (1 / years) - 1, 4) if e1 > 0 else -1,
            "mdd": round(mdd, 4), "sharpe": round(mean / sd * math.sqrt(per_year), 2) if sd else 0,
            "vol": round(sd * math.sqrt(per_year), 4), "trades": len(trades),
            "win_rate": round(len(wins) / len(closed), 3) if closed else None,
            "avg_trade": round(sum(t["ret"] for t in closed) / len(closed), 4) if closed else None,
            "exposure": round(sum(pos) / len(pos), 3) if pos else 0, "final": round(e1)}


def backtest(symbol: str, strategy: str, params: dict, start: str = "", end: str = "", cash: float = START_CASH,
             slippage: float | None = None) -> dict:
    symbol = resolve(symbol)
    if strategy not in STRATEGIES:
        raise ValueError("未知的策略")
    spec = STRATEGIES[strategy]
    p = {}
    for k, (label, d, lo, hi) in spec["params"].items():
        v = params.get(k, d)
        try:
            v = float(v)
        except (TypeError, ValueError):
            v = d
        v = max(lo, min(hi, v))
        p[k] = v if k == "k" else int(v)
    if strategy == "sma" and p["fast"] >= p["slow"]:
        raise ValueError("短均線要比長均線短")
    if strategy == "rsi" and p["low"] >= p["high"]:
        raise ValueError("買進門檻要低於賣出門檻")

    data = bars(symbol, "max" if start and start < "2015-01-01" else "10y")
    bs = [b for b in data["bars"] if (not start or b["t"] >= start) and (not end or b["t"] <= end)]
    if len(bs) < 30:
        raise ValueError("這段期間的資料太少（至少要 30 個交易日）")
    closes = [b["c"] for b in bs]
    pos, lines = spec["fn"](closes, p)
    mk = market(symbol)
    fees = FEES[mk]
    slip = fees[3] if slippage is None else max(0.0, float(slippage))
    per_year = 365 if mk == "crypto" else 252

    equity, trades, markers = _run(bs, pos, cash, fees, slip)
    bh_pos = [1] * len(bs)
    bh_equity, bh_trades, _ = _run(bs, bh_pos, cash, fees, slip)
    result = {
        "id": uuid.uuid4().hex[:8], "at": datetime.now().isoformat(timespec="seconds"),
        "symbol": symbol, "name": data["name"], "currency": data["currency"], "market": mk,
        "strategy": strategy, "strategy_name": spec["name"], "params": p, "cash": cash,
        "fees": {"buy": fees[0], "sell": fees[1], "tax": fees[2], "slippage": slip},
        "start": bs[0]["t"], "end": bs[-1]["t"],
        "metrics": _metrics(bs, equity, trades, pos, per_year),
        "benchmark": _metrics(bs, bh_equity, bh_trades, bh_pos, per_year),
        "bars": bs, "lines": {k: [None if v is None else round(v, 4) for v in vs] for k, vs in lines.items()},
        "equity": [round(x, 2) for x in equity], "bench_equity": [round(x, 2) for x in bh_equity],
        "trades": trades, "markers": markers,
    }
    st = _state()
    st["runs"] = ([{k: result[k] for k in ("id", "at", "symbol", "name", "strategy", "strategy_name", "params", "start", "end")}
                   | {"total": result["metrics"]["total"], "bench": result["benchmark"]["total"]}] + st["runs"])[:20]
    _save(st)
    return result


REVIEW_PROMPT = """你是一位嚴謹的量化研究員，替一位正在學量化交易的台灣使用者檢討一次回測。不要使用任何工具。用繁體中文（台灣用語）。
回測設定與結果：
{summary}

請用 Markdown 寫（300–450 字）：
1. **結果怎麼看**：和買進持有比，報酬、風險（最大回撤、波動）、夏普值各說明什麼。
2. **可能的陷阱**：交易次數夠不夠多、是否只在某段行情有效、參數是否可能過度最佳化、成本影響。
3. **下一步可以試**：2–3 個具體的實驗（換參數範圍做穩健性檢查、換標的、換期間做樣本外測試…）。
最後一句提醒：這是模擬，不構成投資建議。"""


async def review(run: dict) -> str:
    import agents
    m, b = run["metrics"], run["benchmark"]
    pct = lambda x: "—" if x is None else f"{x * 100:.1f}%"  # noqa: E731
    summary = (f"標的 {run['symbol']}（{run['name']}），期間 {run['start']}～{run['end']}，策略「{run['strategy_name']}」參數 {run['params']}，"
               f"成本：買 {run['fees']['buy']*100:.4f}%、賣 {run['fees']['sell']*100:.4f}%、證交稅 {run['fees']['tax']*100:.2f}%、滑價 {run['fees']['slippage']*100:.2f}%。\n"
               f"策略：總報酬 {pct(m['total'])}、年化 {pct(m['cagr'])}、最大回撤 {pct(m['mdd'])}、年化波動 {pct(m['vol'])}、夏普 {m['sharpe']}、"
               f"交易 {m['trades']} 次、勝率 {pct(m['win_rate'])}、平均每筆 {pct(m['avg_trade'])}、持倉時間比例 {pct(m['exposure'])}。\n"
               f"買進持有：總報酬 {pct(b['total'])}、年化 {pct(b['cagr'])}、最大回撤 {pct(b['mdd'])}、夏普 {b['sharpe']}。")
    text, err = "", None
    async for evt in agents.run_agent("claude", REVIEW_PROMPT.format(summary=summary), model="sonnet", readonly=True):
        if evt["type"] == "_finished":
            text, err = evt["text"] or text, evt["error"]
    if not text:
        raise RuntimeError(err or "AI 沒有回應")
    return text.strip()


# ── paper account ────────────────────────────────────────────────

def _state() -> dict:
    try:
        d = json.loads(STATE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        d = {}
    d.setdefault("runs", [])
    d.setdefault("account", None)
    if not d["account"]:
        d["account"] = {"cash": START_CASH, "start_cash": START_CASH, "created": date.today().isoformat(),
                        "positions": {}, "orders": [], "realized": 0.0, "history": []}
    return d


def _save(d: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def order(symbol: str, side: str, qty: float) -> dict:
    symbol = resolve(symbol)
    if side not in ("buy", "sell"):
        raise ValueError("未知的方向")
    mk = market(symbol)
    qty = float(qty)
    if mk != "crypto":
        qty = math.floor(qty)
    if qty <= 0:
        raise ValueError("數量要大於 0")
    q = quote(symbol)
    rate = fx(q["currency"])
    buy_fee, sell_fee, tax, slip = FEES[mk]
    d = _state()
    a = d["account"]
    pos = a["positions"].get(symbol)
    if side == "buy":
        px = q["price"] * (1 + slip)
        cost = qty * px * rate
        fee = cost * buy_fee
        if cost + fee > a["cash"] + 1e-6:
            raise ValueError(f"現金不夠：需要 {cost + fee:,.0f} 元，只有 {a['cash']:,.0f} 元")
        a["cash"] -= cost + fee
        if pos:
            total = pos["qty"] + qty
            pos["avg_twd"] = (pos["avg_twd"] * pos["qty"] + cost + fee) / total
            pos["avg"] = (pos["avg"] * pos["qty"] + qty * px) / total
            pos["qty"] = total
        else:
            a["positions"][symbol] = {"qty": qty, "avg": px, "avg_twd": (cost + fee) / qty, "currency": q["currency"], "name": q["name"]}
        realized = 0.0
    else:
        if not pos or pos["qty"] + 1e-9 < qty:
            raise ValueError(f"持股不夠：只有 {pos['qty'] if pos else 0:g}")
        px = q["price"] * (1 - slip)
        gross = qty * px * rate
        fee = gross * (sell_fee + tax)
        a["cash"] += gross - fee
        realized = gross - fee - pos["avg_twd"] * qty
        a["realized"] += realized
        pos["qty"] -= qty
        if pos["qty"] <= 1e-9:
            del a["positions"][symbol]
    o = {"id": uuid.uuid4().hex[:8], "at": datetime.now().isoformat(timespec="seconds"), "symbol": symbol, "name": q["name"],
         "side": side, "qty": qty, "price": round(px, 4), "currency": q["currency"], "fx": rate, "fee": round(fee, 2),
         "realized": round(realized, 2)}
    a["orders"].insert(0, o)
    a["orders"] = a["orders"][:300]
    _save(d)
    return o


def account() -> dict:
    d = _state()
    a = d["account"]
    rows, value = [], 0.0
    for sym, p in a["positions"].items():
        try:
            q = quote(sym)
            rate = fx(p["currency"])
            price = q["price"]
        except ValueError:
            q, rate, price = {"prev": None}, 1.0, p["avg"]
        mv = p["qty"] * price * rate
        value += mv
        rows.append({"symbol": sym, "name": p["name"], "qty": p["qty"], "avg": p["avg"], "price": price, "currency": p["currency"],
                     "prev": q.get("prev"), "value": round(mv), "cost": round(p["avg_twd"] * p["qty"]),
                     "pnl": round(mv - p["avg_twd"] * p["qty"]), "pnl_pct": round(mv / (p["avg_twd"] * p["qty"]) - 1, 4)})
    total = a["cash"] + value
    today = date.today().isoformat()
    hist = [h for h in a["history"] if h["day"] != today] + [{"day": today, "equity": round(total)}]
    if hist != a["history"]:
        a["history"] = hist[-400:]
        _save(d)
    return {"cash": round(a["cash"]), "value": round(value), "total": round(total), "start_cash": a["start_cash"],
            "return": round(total / a["start_cash"] - 1, 4), "realized": round(a["realized"]),
            "unrealized": round(sum(r["pnl"] for r in rows)), "positions": sorted(rows, key=lambda r: -r["value"]),
            "orders": a["orders"][:50], "history": a["history"], "created": a["created"]}


def reset() -> dict:
    d = _state()
    d["account"] = None
    _save(d)
    return account()


def view() -> dict:
    return {"strategies": strategies(), "popular": [{"symbol": s, "name": n} for s, n in POPULAR], "runs": _state()["runs"],
            "start_cash": START_CASH}
