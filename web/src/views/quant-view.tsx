import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  LineSeries,
  type IChartApi,
  type Time,
} from "lightweight-charts"
import { ArrowCounterClockwiseIcon, MagnifyingGlassIcon, PlayIcon, SparkleIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import {
  api,
  type QuantAccount,
  type QuantData,
  type QuantMetrics,
  type QuantQuote,
  type QuantRun,
  type QuantSymbol,
} from "@/lib/api"
import { renderMarkdown } from "@/lib/markdown"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

// Taiwan convention: red is up, green is down.
const UP = "#ff5a6a"
const DOWN = "#2fd08a"
const LINE_COLORS = ["#ffd278", "#b48cff", "#5ecbff", "#ff9f5a"]
const pct = (x: number | null | undefined, digits = 1) => (x === null || x === undefined ? "—" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(digits)}%`)
const money = (x: number) => Math.round(x).toLocaleString()
const tone = (x: number | null | undefined) => (x === null || x === undefined || x === 0 ? "" : x > 0 ? "text-[#ff7a86]" : "text-[#3ee09a]")

function baseChart(el: HTMLElement): IChartApi {
  return createChart(el, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "rgba(219,232,255,0.6)", fontFamily: "Geist Mono Variable, monospace", fontSize: 11 },
    grid: { vertLines: { color: "rgba(94,203,255,0.06)" }, horzLines: { color: "rgba(94,203,255,0.08)" } },
    rightPriceScale: { borderColor: "rgba(94,203,255,0.25)" },
    timeScale: { borderColor: "rgba(94,203,255,0.25)" },
    crosshair: { horzLine: { color: "rgba(94,203,255,0.5)" }, vertLine: { color: "rgba(94,203,255,0.5)" } },
  })
}

function PriceChart({ run }: { run: QuantRun }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const chart = baseChart(box.current)
    const candles = chart.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN })
    candles.setData(run.bars.map((b) => ({ time: b.t as Time, open: b.o, high: b.h, low: b.l, close: b.c })))
    Object.entries(run.lines).forEach(([, vs], i) => {
      const s = chart.addSeries(LineSeries, { color: LINE_COLORS[i % LINE_COLORS.length], lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
      s.setData(run.bars.flatMap((b, j) => (vs[j] === null ? [] : [{ time: b.t as Time, value: vs[j] as number }])))
    })
    createSeriesMarkers(candles, run.markers.map((m) => ({
      time: m.t as Time, position: m.side === "buy" ? "belowBar" : "aboveBar", color: m.side === "buy" ? "#ffd278" : "#e8f6ff",
      shape: m.side === "buy" ? "arrowUp" : "arrowDown", text: m.side === "buy" ? "買" : "賣",
    })))
    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [run])
  return <div ref={box} className="h-[340px] w-full" />
}

function EquityChart({ series }: { series: { name: string; color: string; points: { t: string; v: number }[] }[] }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const chart = baseChart(box.current)
    for (const s of series) {
      const line = chart.addSeries(LineSeries, { color: s.color, lineWidth: 2, priceLineVisible: false, title: s.name })
      line.setData(s.points.map((p) => ({ time: p.t as Time, value: p.v })))
    }
    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [series])
  return <div ref={box} className="h-[220px] w-full" />
}

/** Type a name or code; picks from the popular list and Yahoo's search. */
function SymbolPicker({ value, onPick, popular }: { value: string; onPick: (s: QuantSymbol) => void; popular: QuantSymbol[] }) {
  const [q, setQ] = useState(value)
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<QuantSymbol[]>(popular)
  useEffect(() => setQ(value), [value])
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => {
      api.quantSearch(q === value ? "" : q).then(setHits, () => setHits([]))
    }, 300)
    return () => clearTimeout(t)
  }, [q, open, value])
  return (
    <div className="relative">
      <label className="flex items-center gap-2">
        <MagnifyingGlassIcon className="size-4 shrink-0 text-[rgb(219_232_255/0.5)]" />
        <input className="hud-input w-full" value={q} placeholder="代號或名稱：2330、台積電、AAPL、BTC-USD"
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onChange={(e) => setQ(e.target.value)} />
      </label>
      {open && hits.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto border border-[rgb(94_203_255/0.4)] bg-[rgb(6_16_32/0.97)] py-1 shadow-[0_8px_30px_rgb(0_0_0/0.5)]">
          {hits.map((h) => (
            <li key={h.symbol}>
              <button type="button" onMouseDown={() => { onPick(h); setQ(h.symbol); setOpen(false) }}
                className="flex w-full items-baseline gap-3 px-3 py-1.5 text-left hover:bg-[rgb(94_203_255/0.12)]">
                <span className="w-24 shrink-0 font-mono text-[12.5px] text-[rgb(94_203_255)]">{h.symbol}</span>
                <span className="truncate text-[13px]">{h.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const PERIODS = [
  { label: "1 年", years: 1 }, { label: "3 年", years: 3 }, { label: "5 年", years: 5 }, { label: "10 年", years: 10 }, { label: "最長", years: 0 },
]
const yearsAgo = (n: number) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - n)
  return d.toISOString().slice(0, 10)
}

function Stat({ label, a, b, fmt, better }: { label: string; a: number | null; b: number | null; fmt: (x: number | null) => string; better?: "high" | "low" }) {
  const win = a !== null && b !== null && better ? (better === "high" ? a > b : a > b /* drawdown is negative: closer to 0 is better */) : null
  return (
    <div className="border border-[rgb(94_203_255/0.18)] px-3 py-2.5">
      <p className="sys-label text-[9.5px]">{label}</p>
      <p className={cn("mt-1 font-mono text-[18px] tabular-nums", win ? "sys-glow-text" : "")}>{fmt(a)}</p>
      <p className="font-mono text-[11px] text-[rgb(219_232_255/0.45)] tabular-nums">持有 {fmt(b)}</p>
    </div>
  )
}

function Backtest({ d, busy, onRan }: { d: QuantData; busy: boolean; onRan: () => void }) {
  const [sym, setSym] = useState<QuantSymbol>(d.popular[0])
  const [strategy, setStrategy] = useState(d.strategies[0].id)
  const spec = d.strategies.find((s) => s.id === strategy)!
  const [params, setParams] = useState<Record<string, number>>({})
  const [period, setPeriod] = useState(5)
  const [cash, setCash] = useState(d.start_cash)
  const [run, setRun] = useState<QuantRun | null>(null)
  const [running, setRunning] = useState(false)
  const [review, setReview] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)

  useEffect(() => setParams(Object.fromEntries(spec.params.map((p) => [p.key, p.default]))), [spec])

  const go = async () => {
    setRunning(true)
    setReview(null)
    try {
      setRun(await api.quantBacktest({ symbol: sym.symbol, strategy, params, start: period ? yearsAgo(period) : "1990-01-01", end: "", cash }))
      onRan()
    } catch (e) {
      toast.error("回測失敗", { description: (e as Error).message })
    } finally {
      setRunning(false)
    }
  }
  const askReview = async () => {
    if (!run) return
    setReviewing(true)
    try {
      setReview((await api.quantReview(run)).text)
    } catch (e) {
      toast.error("AI 檢討失敗", { description: (e as Error).message })
    } finally {
      setReviewing(false)
    }
  }

  const equity = useMemo(() => run && [
    { name: run.strategy_name, color: "#5ecbff", points: run.bars.map((b, i) => ({ t: b.t, v: run.equity[i] })) },
    { name: "買進持有", color: "rgba(219,232,255,0.45)", points: run.bars.map((b, i) => ({ t: b.t, v: run.bench_equity[i] })) },
  ], [run])

  const m = run?.metrics as QuantMetrics | undefined
  const b = run?.benchmark as QuantMetrics | undefined

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Win code="SETUP" title="回測設定">
          <div className="space-y-4 text-[12.5px] text-[rgb(219_232_255/0.65)]">
            <div>
              <p className="mb-1.5">標的</p>
              <SymbolPicker value={sym.symbol} popular={d.popular} onPick={setSym} />
              <p className="mt-1 pl-6 text-[12px] text-white/80">{sym.name}</p>
            </div>
            <div>
              <p className="mb-1.5">期間</p>
              <div className="flex flex-wrap gap-1">
                {PERIODS.map((p) => (
                  <button key={p.label} type="button" onClick={() => setPeriod(p.years)} className={cn("hud-slot px-2.5 py-1 text-[12.5px]", period === p.years && "on")}>{p.label}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5">策略</p>
              <select className="hud-input w-full" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
                {d.strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <p className="mt-1.5 leading-relaxed">{spec.desc}</p>
            </div>
            {spec.params.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {spec.params.map((p) => (
                  <label key={p.key}>
                    {p.label}
                    <input type="number" className="hud-input mt-1 w-full" min={p.min} max={p.max} step={p.key === "k" ? 0.5 : 1}
                      value={params[p.key] ?? p.default} onChange={(e) => setParams({ ...params, [p.key]: Number(e.target.value) })} />
                  </label>
                ))}
              </div>
            )}
            <label className="block">
              初始資金（元）
              <input type="number" className="hud-input mt-1 w-full" value={cash} step={100000} onChange={(e) => setCash(Number(e.target.value))} />
            </label>
            <Button className="w-full" onClick={go} disabled={running}>
              {running ? <ThinkingOrb state="working" size={20} theme="auto" /> : <PlayIcon weight="fill" />}
              {running ? "回測中…" : "執行回測"}
            </Button>
            <p className="text-[11.5px] leading-relaxed text-[rgb(219_232_255/0.4)]">
              只做多。訊號用收盤價判斷、隔天開盤成交；含手續費（台股另含證交稅）與滑價，價格已還原除權息。
            </p>
          </div>
        </Win>
        {d.runs.length > 0 && (
          <Win code="HISTORY" title="最近的回測">
            <ul className="space-y-1.5 text-[12.5px]">
              {d.runs.slice(0, 8).map((r) => (
                <li key={r.id} className="flex items-baseline gap-2">
                  <span className="w-20 shrink-0 truncate font-mono text-[rgb(94_203_255)]">{r.symbol}</span>
                  <span className="min-w-0 flex-1 truncate">{r.strategy_name}</span>
                  <span className={cn("font-mono", tone(r.total))} title={`買進持有 ${pct(r.bench, 0)}`}>{pct(r.total, 0)}</span>
                </li>
              ))}
            </ul>
          </Win>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        {!run ? (
          <Win code="RESULT" title="結果">
            <div className="py-16 text-center text-[13.5px] text-[rgb(219_232_255/0.55)]">
              選標的和策略，按「執行回測」。<br />結果會和「一開始買進、一直抱著」比較，看策略到底有沒有加分。
            </div>
          </Win>
        ) : (
          <>
            <Win code="RESULT" title={`${run.symbol} ${run.name} · ${run.strategy_name} · ${run.start} ～ ${run.end}`}>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="總報酬" a={m!.total} b={b!.total} fmt={(x) => pct(x, 0)} better="high" />
                <Stat label="年化報酬" a={m!.cagr} b={b!.cagr} fmt={(x) => pct(x)} better="high" />
                <Stat label="最大回撤" a={m!.mdd} b={b!.mdd} fmt={(x) => pct(x)} better="low" />
                <Stat label="夏普值" a={m!.sharpe} b={b!.sharpe} fmt={(x) => (x === null ? "—" : x.toFixed(2))} better="high" />
                <Stat label="年化波動" a={m!.vol} b={b!.vol} fmt={(x) => pct(x).replace("+", "")} />
                <Stat label="持倉時間" a={m!.exposure} b={b!.exposure} fmt={(x) => pct(x, 0).replace("+", "")} />
              </div>
              <p className="mt-3 text-[12.5px] text-[rgb(219_232_255/0.6)]">
                交易 {m!.trades} 次 · 勝率 {m!.win_rate === null ? "—" : `${Math.round(m!.win_rate * 100)}%`} · 平均每筆 {pct(m!.avg_trade)} ·
                期末資產 <span className="font-mono text-white">{money(m!.final)}</span>（持有 {money(b!.final)}）
              </p>
              <div className="mt-4"><PriceChart run={run} /></div>
              <div className="mt-2 flex flex-wrap gap-x-4 text-[11.5px] text-[rgb(219_232_255/0.55)]">
                {Object.keys(run.lines).map((k, i) => <span key={k}><i className="mr-1 inline-block h-0.5 w-3 align-middle" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />{k}</span>)}
                <span><span className="text-[#ffd278]">▲買</span>／<span className="text-[#e8f6ff]">▼賣</span>（隔天開盤成交）</span>
              </div>
            </Win>

            <Win code="EQUITY" title="資產曲線：策略 vs 買進持有">
              {equity && <EquityChart series={equity} />}
            </Win>

            <div className="grid gap-4 lg:grid-cols-2">
              <Win code="TRADES" title={`交易紀錄（${run.trades.length}）`}>
                <div className="max-h-[300px] overflow-y-auto">
                  <table className="w-full font-mono text-[12px]">
                    <thead className="text-[rgb(219_232_255/0.45)]">
                      <tr><th className="pb-1 text-left font-normal">進場</th><th className="pb-1 text-left font-normal">出場</th><th className="pb-1 text-right font-normal">天數</th><th className="pb-1 text-right font-normal">報酬</th></tr>
                    </thead>
                    <tbody>
                      {[...run.trades].reverse().map((t) => (
                        <tr key={t.in} className="border-t border-[rgb(94_203_255/0.1)]">
                          <td className="py-1">{t.in}</td>
                          <td className="py-1">{t.out ?? <span className="text-[rgb(255_210_120)]">持有中</span>}</td>
                          <td className="py-1 text-right">{t.days}</td>
                          <td className={cn("py-1 text-right", tone(t.ret))}>{pct(t.ret)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Win>
              <Win code="REVIEW" title="AI 檢討"
                aside={<Button size="xs" variant="outline" onClick={askReview} disabled={reviewing || busy}>{reviewing ? <ThinkingOrb state="composing" size={20} theme="auto" /> : <SparkleIcon />}{review ? "重新檢討" : "請 AI 檢討"}</Button>}>
                {review ? (
                  <div className="prose-agent text-[13.5px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(review) }} />
                ) : (
                  <p className="text-[12.5px] leading-relaxed text-[rgb(219_232_255/0.55)]">
                    請 AI 看這次結果：跟買進持有比好在哪、有沒有過度最佳化或樣本太少的陷阱、下一步可以做什麼實驗。
                  </p>
                )}
              </Win>
            </div>
          </>
        )}
        <p className="text-[11.5px] text-[rgb(219_232_255/0.35)]">回測是用過去的資料模擬，不代表未來績效，也不構成投資建議。</p>
      </div>
    </div>
  )
}

function Paper({ popular }: { popular: QuantSymbol[] }) {
  const [a, setA] = useState<QuantAccount | null>(null)
  const [sym, setSym] = useState<QuantSymbol | null>(null)
  const [q, setQ] = useState<QuantQuote | null>(null)
  const [side, setSide] = useState<"buy" | "sell">("buy")
  const [qty, setQty] = useState(1)
  const [sending, setSending] = useState(false)

  const load = useCallback(() => api.quantAccount().then(setA, (e: Error) => toast.error("無法讀取帳戶", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (!sym) return setQ(null)
    api.quantQuote(sym.symbol).then(setQ, (e: Error) => { toast.error(e.message); setQ(null) })
  }, [sym])

  const send = async () => {
    if (!sym) return
    setSending(true)
    try {
      const r = await api.quantOrder(sym.symbol, side, qty)
      setA(r.account)
      notify(`${side === "buy" ? "買進" : "賣出"} ${r.order.name} ${r.order.qty.toLocaleString()} 股`, `成交價 ${r.order.price.toLocaleString()} ${r.order.currency} · 手續費與稅 ${money(r.order.fee)} 元`)
    } catch (e) {
      toast.error("下單失敗", { description: (e as Error).message })
    } finally {
      setSending(false)
    }
  }
  const reset = async () => {
    if (!confirm("把模擬帳戶重設回 1,000,000 元？持股和紀錄都會清空。")) return
    setA(await api.quantReset())
  }

  const history = useMemo(() => a && a.history.length > 1 ? [{ name: "總資產", color: "#5ecbff", points: a.history.map((h) => ({ t: h.day, v: h.equity })) }] : null, [a])

  if (!a) return <Skeleton className="h-96 bg-subtle" />
  const isTw = sym?.symbol.endsWith(".TW") || sym?.symbol.endsWith(".TWO")
  const est = q ? q.price * qty * (q.currency === "TWD" ? 1 : 0) : 0
  const held = a.positions.find((p) => p.symbol === sym?.symbol)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["總資產", money(a.total), ""],
          ["報酬率", pct(a.return, 2), tone(a.return)],
          ["未實現損益", money(a.unrealized), tone(a.unrealized)],
          ["現金", money(a.cash), ""],
        ].map(([k, v, c]) => (
          <div key={k} className="sys-window px-4 py-3">
            <p className="sys-label text-[9.5px]">{k}</p>
            <p className={cn("mt-1 font-mono text-[22px] tabular-nums", c || "sys-glow-text")}>{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Win code="ORDER" title="下單（市價）">
          <div className="space-y-3 text-[12.5px] text-[rgb(219_232_255/0.65)]">
            <SymbolPicker value={sym?.symbol ?? ""} popular={popular} onPick={setSym} />
            {q && (
              <div className="flex items-baseline justify-between border border-[rgb(94_203_255/0.18)] px-3 py-2">
                <span className="truncate text-[13px] text-white">{q.name}</span>
                <span className="font-mono">
                  <span className="text-[16px] text-white">{q.price.toLocaleString()}</span>
                  {q.prev ? <span className={cn("ml-2", tone(q.price - q.prev))}>{pct(q.price / q.prev - 1, 2)}</span> : null}
                  <span className="ml-1 text-[11px] text-[rgb(219_232_255/0.45)]">{q.currency}</span>
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => setSide("buy")} className={cn("hud-slot py-1.5 text-[13px]", side === "buy" && "on !text-[#ff7a86]")}>買進</button>
              <button type="button" onClick={() => setSide("sell")} className={cn("hud-slot py-1.5 text-[13px]", side === "sell" && "on !text-[#3ee09a]")}>賣出</button>
            </div>
            <label className="block">
              數量（{isTw ? "股，1 張 = 1000 股，可下零股" : "股／顆"}）
              <input type="number" className="hud-input mt-1 w-full" min={0} step={isTw ? 1 : "any"} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
            </label>
            {isTw && (
              <div className="flex gap-1">
                {[1, 100, 1000].map((n) => <button key={n} type="button" onClick={() => setQty(n)} className="hud-slot px-2 py-0.5 text-[12px]">{n === 1000 ? "1 張" : `${n} 股`}</button>)}
              </div>
            )}
            {held && <p>目前持有 {held.qty.toLocaleString()}，均價 {held.avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>}
            {q && q.currency === "TWD" && <p>預估金額 <span className="font-mono text-white">{money(est)}</span> 元（不含手續費）</p>}
            <Button className="w-full" onClick={send} disabled={!sym || !q || sending || qty <= 0}>
              {side === "buy" ? "送出買單" : "送出賣單"}
            </Button>
            <p className="text-[11.5px] leading-relaxed text-[rgb(219_232_255/0.4)]">
              用最新報價（可能延遲）加滑價成交。外幣資產以即時匯率換成台幣扣款。這是模擬帳戶，不會送出真實委託。
            </p>
          </div>
        </Win>

        <div className="min-w-0 space-y-4">
          <Win code="POSITIONS" title={`持股（${a.positions.length}）`}
            aside={<button type="button" onClick={reset} className="flex items-center gap-1 text-[12px] text-[rgb(219_232_255/0.45)] hover:text-white"><ArrowCounterClockwiseIcon className="size-3.5" />重設帳戶</button>}>
            {a.positions.length ? (
              <table className="w-full text-[12.5px]">
                <thead className="text-[rgb(219_232_255/0.45)]">
                  <tr><th className="pb-1 text-left font-normal">標的</th><th className="pb-1 text-right font-normal">數量</th><th className="pb-1 text-right font-normal">均價</th><th className="pb-1 text-right font-normal">現價</th><th className="pb-1 text-right font-normal">市值（元）</th><th className="pb-1 text-right font-normal">損益</th></tr>
                </thead>
                <tbody className="font-mono">
                  {a.positions.map((p) => (
                    <tr key={p.symbol} className="cursor-pointer border-t border-[rgb(94_203_255/0.1)] hover:bg-[rgb(94_203_255/0.06)]" onClick={() => setSym({ symbol: p.symbol, name: p.name })}>
                      <td className="py-1.5 font-sans"><span className="text-[rgb(94_203_255)]">{p.symbol}</span> <span className="text-[rgb(219_232_255/0.6)]">{p.name}</span></td>
                      <td className="py-1.5 text-right">{p.qty.toLocaleString()}</td>
                      <td className="py-1.5 text-right">{p.avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                      <td className="py-1.5 text-right">{p.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                      <td className="py-1.5 text-right">{money(p.value)}</td>
                      <td className={cn("py-1.5 text-right", tone(p.pnl))}>{money(p.pnl)}<span className="ml-1 text-[11px]">{pct(p.pnl_pct)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="py-6 text-center text-[13px] text-[rgb(219_232_255/0.5)]">還沒有持股。從左邊挑一檔下第一筆單。</p>
            )}
          </Win>

          {history && (
            <Win code="EQUITY" title="總資產變化"><EquityChart series={history} /></Win>
          )}

          <Win code="ORDERS" title="成交紀錄">
            {a.orders.length ? (
              <ul className="max-h-[260px] space-y-1 overflow-y-auto font-mono text-[12px]">
                {a.orders.map((o) => (
                  <li key={o.id} className="flex gap-3">
                    <span className="w-28 shrink-0 text-[rgb(219_232_255/0.45)]">{o.at.slice(5, 16).replace("T", " ")}</span>
                    <span className={cn("w-8", o.side === "buy" ? "text-[#ff7a86]" : "text-[#3ee09a]")}>{o.side === "buy" ? "買" : "賣"}</span>
                    <span className="min-w-0 flex-1 truncate font-sans">{o.symbol} {o.name}</span>
                    <span>{o.qty.toLocaleString()} @ {o.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                    {o.side === "sell" && <span className={cn("w-20 text-right", tone(o.realized))}>{money(o.realized)}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12.5px] text-[rgb(219_232_255/0.45)]">還沒有成交。</p>
            )}
          </Win>
        </div>
      </div>
      <p className="text-[11.5px] text-[rgb(219_232_255/0.35)]">模擬帳戶只用來練習，不連結任何券商，也不構成投資建議。</p>
    </div>
  )
}

/** 量化: strategy backtests and a paper-trading account (simulation only). */
export function QuantView({ tab, busy }: { tab: "quant" | "paper"; busy: boolean }) {
  const [d, setD] = useState<QuantData | null>(null)
  const load = useCallback(() => api.quant().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">
        {tab === "quant" ? <Backtest d={d} busy={busy} onRan={load} /> : <Paper popular={d.popular} />}
      </div>
    </div>
  )
}
