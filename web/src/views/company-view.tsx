import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowSquareOutIcon, CaretDownIcon, GearIcon, MagnifyingGlassIcon, SparkleIcon, StarIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import {
  api,
  type Company,
  type CompanyHit,
  type CompanyHome,
  type CompanySummary,
  type QuantQuote,
  type SecFiling,
  type TwCompany,
  type UsCompany,
} from "@/lib/api"
import { renderMarkdown } from "@/lib/markdown"
import { href, navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

const QUICK = [
  { id: "tw:2330", label: "台積電" }, { id: "tw:2317", label: "鴻海" }, { id: "tw:2454", label: "聯發科" }, { id: "tw:2308", label: "台達電" },
  { id: "us:1045810", label: "NVIDIA" }, { id: "us:320193", label: "Apple" }, { id: "us:789019", label: "Microsoft" }, { id: "us:1046179", label: "TSMC（SEC）" },
]
const ITEM_8K: Record<string, string> = {
  "1.01": "重大合約", "1.02": "終止重大合約", "2.01": "併購／處分資產", "2.02": "財報發布", "2.03": "新增重大債務", "2.05": "重組", "2.06": "資產減損",
  "3.01": "下市通知", "5.02": "董事／高管異動", "5.03": "章程修改", "5.07": "股東會表決結果", "7.01": "公開揭露（Reg FD）", "8.01": "其他事件", "9.01": "財務報表與附件",
}
const pct = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "—" : `${(x * 100).toFixed(d)}%`)
const signed = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "—" : `${x >= 0 ? "+" : ""}${x.toFixed(d)}%`)
const yi = (thousand: number | null | undefined) => (thousand === null || thousand === undefined ? "—" : (thousand / 1e5).toLocaleString(undefined, { maximumFractionDigits: 1 }))
const big = (x: number | string | null | undefined) => {
  if (typeof x !== "number") return "—"
  const a = Math.abs(x)
  return a >= 1e9 ? `${(x / 1e9).toLocaleString(undefined, { maximumFractionDigits: 1 })}B` : a >= 1e6 ? `${(x / 1e6).toFixed(0)}M` : x.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
const tone = (x: number | null | undefined) => (x === null || x === undefined || x === 0 ? "" : x > 0 ? "text-[#ff7a86]" : "text-[#3ee09a]")

function Summary({ s }: { s: CompanySummary }) {
  return (
    <div className="mt-2 border-l-2 border-[rgb(94_203_255/0.6)] bg-[rgb(94_203_255/0.04)] px-4 py-3">
      <div className="prose-agent text-[13.5px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.text) }} />
      <p className="mt-2 text-[11.5px] text-[rgb(219_232_255/0.45)]">AI 摘要 · {s.at.replace("T", " ")} · 已存到 {s.note}</p>
    </div>
  )
}

function AskButton({ busy, disabled, title, onClick }: { busy: boolean; disabled?: boolean; title?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled} title={title}
      className="flex shrink-0 items-center gap-1 text-[12px] text-[rgb(94_203_255)] hover:text-white disabled:opacity-40">
      {busy ? <ThinkingOrb state="composing" size={20} theme="auto" /> : <SparkleIcon className="size-3.5" />}AI 摘要
    </button>
  )
}

function RevenueBars({ rows }: { rows: TwCompany["revenue"] }) {
  const max = Math.max(1, ...rows.map((r) => r.rev ?? 0))
  return (
    <div className="flex h-36 items-end gap-1">
      {rows.map((r) => (
        <div key={r.month} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${r.month}：${yi(r.rev)} 億，年增 ${signed(r.yoy)}`}>
          <span className={cn("font-mono text-[10px]", tone(r.yoy))}>{signed(r.yoy, 0)}</span>
          <span className="w-full max-w-10 bg-[rgb(94_203_255/0.7)] shadow-[0_0_8px_rgb(94_203_255/0.5)]" style={{ height: `${Math.max(3, ((r.rev ?? 0) / max) * 96)}px` }} />
          <span className="font-mono text-[10px] text-[rgb(219_232_255/0.5)]">{String(r.month).slice(-2)}月</span>
        </div>
      ))}
    </div>
  )
}

function Tw({ c, busy, ask, asking }: { c: TwCompany; busy: boolean; ask: (ref: string) => void; asking: string | null }) {
  const [open, setOpen] = useState<number | null>(0)
  const last = c.revenue[c.revenue.length - 1]
  const newsKey = (i: number) => `${c.id}|news|${c.news[i].date}|${c.news[i].title.slice(0, 40)}`
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Win code="REVENUE" title="月營收（千元 → 億元）">
          {last ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div><p className="sys-label text-[9.5px]">{last.month} 營收</p><p className="sys-glow-text font-mono text-[20px]">{yi(last.rev)}<span className="ml-1 text-[11px]">億</span></p></div>
                <div><p className="sys-label text-[9.5px]">年增率</p><p className={cn("font-mono text-[20px]", tone(last.yoy))}>{signed(last.yoy)}</p></div>
                <div><p className="sys-label text-[9.5px]">今年累計年增</p><p className={cn("font-mono text-[20px]", tone(last.ytd_yoy))}>{signed(last.ytd_yoy)}</p></div>
              </div>
              {last.note && last.note !== "-" && <p className="mt-2 text-[12.5px] text-[rgb(255_225_170/0.9)]">公司說明：{last.note}</p>}
              <div className="mt-4">{c.revenue.length > 1 ? <RevenueBars rows={c.revenue} /> : <p className="text-[12px] text-[rgb(219_232_255/0.45)]">{c.history_note}</p>}</div>
            </>
          ) : <p className="text-[13px] text-[rgb(219_232_255/0.5)]">還沒有月營收資料。</p>}
        </Win>
        <Win code="QUARTERLY" title="季報：獲利能力">
          {c.margins.length ? (
            <table className="w-full font-mono text-[12.5px]">
              <thead className="text-[rgb(219_232_255/0.45)]"><tr>{["季", "營收（億）", "毛利率", "營益率", "淨利率", "EPS"].map((h) => <th key={h} className="pb-1 text-right font-normal first:text-left">{h}</th>)}</tr></thead>
              <tbody>
                {[...c.margins].reverse().map((m) => (
                  <tr key={m.q} className="border-t border-[rgb(94_203_255/0.1)]">
                    <td className="py-1">{m.q}</td><td className="py-1 text-right">{yi(m.revenue)}</td><td className="py-1 text-right">{pct(m.gross)}</td>
                    <td className="py-1 text-right">{pct(m.operating)}</td><td className="py-1 text-right">{pct(m.net)}</td><td className="py-1 text-right">{m.eps ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-[13px] text-[rgb(219_232_255/0.5)]">還沒有季報資料。</p>}
          <p className="mt-3 text-[11.5px] text-[rgb(219_232_255/0.4)]">{c.history_note}</p>
        </Win>
      </div>

      <Win code="ANNOUNCEMENTS" title={`重大訊息（${c.news.length}）`}>
        {c.news.length ? (
          <ul className="divide-y divide-[rgb(94_203_255/0.12)]">
            {c.news.map((n, i) => {
              const s = c.summaries[newsKey(i)]
              return (
                <li key={`${n.date}-${n.title}`} className="py-2.5">
                  <div className="flex items-start gap-3">
                    <span className="w-24 shrink-0 font-mono text-[12px] text-[rgb(219_232_255/0.5)]">{n.date}</span>
                    <button type="button" onClick={() => setOpen(open === i ? null : i)} className="min-w-0 flex-1 text-left text-[13.5px] hover:text-white">
                      {n.title}<CaretDownIcon className={cn("ml-1 inline size-3 transition-transform", open === i && "rotate-180")} />
                    </button>
                    <AskButton busy={asking === `news:${i}`} disabled={busy} onClick={() => ask(`news:${i}`)} />
                  </div>
                  {open === i && <pre className="mt-2 ml-27 font-sans text-[12.5px] leading-relaxed whitespace-pre-wrap text-[rgb(219_232_255/0.75)]">{n.body}</pre>}
                  {s && <div className="ml-27"><Summary s={s} /></div>}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[13px] leading-relaxed text-[rgb(219_232_255/0.55)]">
            最近沒有收到這家公司的重大訊息。證交所開放資料每天只提供當日公告，從現在起看到的都會留在這裡；更早的公告請到公開資訊觀測站查。
          </p>
        )}
      </Win>

      <div className="grid gap-4 lg:grid-cols-2">
        <Win code="DOCUMENTS" title="原始文件">
          <ul className="space-y-1.5">
            {[...c.docs, ...c.links].map((d) => (
              <li key={d.url + d.label}>
                <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[13.5px] text-[rgb(94_203_255)] hover:text-white">
                  <ArrowSquareOutIcon className="size-4 shrink-0" />{d.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] leading-relaxed text-[rgb(219_232_255/0.4)]">年報與財報電子書來自證交所「電子資料查詢作業」，開啟後點檔名下載 PDF。公開資訊觀測站不允許程式讀取，只能自己打開查詢。</p>
        </Win>
        <Win code="DIVIDENDS" title="股利與股東">
          {c.dividends.length ? (
            <ul className="space-y-1 text-[12.5px]">
              {c.dividends.map((d, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-32 shrink-0 text-[rgb(219_232_255/0.6)]">{d["股利年度"]} 年 {d["股利所屬年(季)度"]}</span>
                  <span>現金股利 <span className="font-mono text-white">{Number(d["股東配發-盈餘分配之現金股利(元/股)"] || 0).toFixed(2)}</span> 元</span>
                  <span className="text-[rgb(219_232_255/0.45)]">{d["決議（擬議）進度"]}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-[12.5px] text-[rgb(219_232_255/0.5)]">開放資料裡目前沒有這家公司的股利分派紀錄。</p>}
          {c.major_holders.length > 0 && <p className="mt-3 text-[12.5px]">持股逾 10% 大股東：{c.major_holders.join("、")}</p>}
        </Win>
      </div>
    </>
  )
}

function Us({ c, busy, ask, asking, onSettings }: { c: UsCompany; busy: boolean; ask: (ref: string) => void; asking: string | null; onSettings: () => void }) {
  const [group, setGroup] = useState("年報季報")
  const shown = useMemo(() => {
    const forms = c.form_groups[group]
    return (forms ? c.filings.filter((f) => forms.includes(f.form)) : c.filings).slice(0, 80)
  }, [c, group])
  const rows: [string, string, (v: Record<string, number | string | null>) => string][] = [
    ["營收", "", (r) => big(r["營收"])], ["毛利率", "", (r) => pct(r["毛利率"] as number | null)], ["營業利益率", "", (r) => pct(r["營業利益率"] as number | null)],
    ["淨利", "", (r) => big(r["淨利"])], ["淨利率", "", (r) => pct(r["淨利率"] as number | null)], ["稀釋 EPS", "", (r) => (typeof r["稀釋 EPS"] === "number" ? (r["稀釋 EPS"] as number).toFixed(2) : "—")],
    ["營業現金流", "", (r) => big(r["營業現金流"])], ["自由現金流", "", (r) => big(r["自由現金流"])], ["總資產", "", (r) => big(r["總資產"])], ["股東權益", "", (r) => big(r["股東權益"])],
  ]
  const label = (f: SecFiling) => {
    const items = f.items ? f.items.split(",").map((x) => ITEM_8K[x.trim()]).filter(Boolean) : []
    return [c.form_notes[f.form], ...items].filter(Boolean).join("、") || f.desc
  }
  return (
    <>
      <Win code="FINANCIALS" title={`年度財務（XBRL，${c.currency}）`}>
        {c.financials.length ? (
          <div className="overflow-x-auto">
            <table className="w-full font-mono text-[12.5px]">
              <thead className="text-[rgb(219_232_255/0.45)]"><tr><th className="pb-1 text-left font-normal">會計年度</th>{c.financials.map((r) => <th key={String(r.year)} className="pb-1 text-right font-normal">{r.year}</th>)}</tr></thead>
              <tbody>
                {rows.map(([k, , f]) => (
                  <tr key={k} className="border-t border-[rgb(94_203_255/0.1)]">
                    <td className="py-1 font-sans text-[rgb(219_232_255/0.75)]">{k}</td>
                    {c.financials.map((r) => <td key={String(r.year)} className="py-1 text-right">{f(r)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-[13px] text-[rgb(219_232_255/0.5)]">SEC 沒有這家公司的 XBRL 財務資料。</p>}
        <p className="mt-3 text-[11.5px] text-[rgb(219_232_255/0.4)]">數字直接取自公司向 SEC 申報的年報（10-K／20-F）XBRL 標記，以會計年度結束日歸年；EPS 是申報當時的數字，沒有調整之後的股票分割。</p>
      </Win>

      <Win code="FILINGS" title="SEC 申報文件"
        aside={!c.sec_ready && <button type="button" onClick={onSettings} className="flex items-center gap-1 text-[12px] text-[rgb(255_210_120)] hover:text-white"><GearIcon className="size-3.5" />設定後才能 AI 讀原文</button>}>
        <div className="mb-3 flex flex-wrap gap-1">
          {[...Object.keys(c.form_groups), "全部"].map((g) => (
            <button key={g} type="button" onClick={() => setGroup(g)} className={cn("hud-slot px-3 py-1 text-[12.5px]", group === g && "on")}>{g}</button>
          ))}
        </div>
        <ul className="divide-y divide-[rgb(94_203_255/0.12)]">
          {shown.map((f) => {
            const s = c.summaries[`${c.id}|${f.acc}`]
            return (
              <li key={f.acc} className="py-2">
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 font-mono text-[12px] text-[rgb(219_232_255/0.5)]">{f.date}</span>
                  <span className="w-20 shrink-0 font-mono text-[12.5px] text-[rgb(94_203_255)]">{f.form}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{label(f)}</span>
                  <a href={f.url} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 text-[12px] text-[rgb(219_232_255/0.6)] hover:text-white"><ArrowSquareOutIcon className="size-3.5" />原文</a>
                  <AskButton busy={asking === f.acc} disabled={busy || !c.sec_ready} title={c.sec_ready ? "讓 AI 讀原文並摘要" : "先設定 SEC 聯絡方式"} onClick={() => ask(f.acc)} />
                </div>
                {s && <Summary s={s} />}
              </li>
            )
          })}
          {!shown.length && <li className="py-3 text-[13px] text-[rgb(219_232_255/0.5)]">這一類沒有申報。</li>}
        </ul>
      </Win>
    </>
  )
}

function Settings({ home, onSaved }: { home: CompanyHome; onSaved: (h: CompanyHome) => void }) {
  const [v, setV] = useState(home.sec_contact)
  const save = async () => {
    try {
      onSaved(await api.companyAction<CompanyHome>("contact", { contact: v }))
      toast.success("已儲存")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <div className="space-y-2 text-[12.5px] text-[rgb(219_232_255/0.65)]">
      <p className="leading-relaxed">SEC 規定程式讀取申報文件時要附上聯絡方式（名字與 email），只會送給 sec.gov。不填也能看清單、點原文；填了才能讓 AI 讀 SEC 原文。</p>
      <input className="hud-input w-full" placeholder="例如：王小明 you@example.com" value={v} onChange={(e) => setV(e.target.value)} />
      <div className="flex justify-end"><Button size="xs" onClick={save}>儲存</Button></div>
    </div>
  )
}

/** 企業: company research from primary sources (Taiwan exchanges' open data, SEC EDGAR). */
export function CompanyView({ id, busy }: { id?: string; busy: boolean }) {
  const [home, setHome] = useState<CompanyHome | null>(null)
  const [c, setC] = useState<Company | null>(null)
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<CompanyHit[]>([])
  const [quote, setQuote] = useState<QuantQuote | null>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)

  useEffect(() => {
    api.companyHome().then(setHome, (e: Error) => toast.error(e.message))
  }, [])
  const load = useCallback((cid: string) => {
    setLoading(true)
    setQuote(null)
    api.company(cid).then((x) => {
      setC(x)
      if (x.symbol) api.quantQuote(x.symbol).then(setQuote, () => setQuote(null))
    }, (e: Error) => toast.error("讀取失敗", { description: e.message })).finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (id) load(id)
    else setC(null)
  }, [id, load])
  useEffect(() => {
    if (!q.trim()) return setHits([])
    const t = setTimeout(() => api.companySearch(q).then(setHits, () => setHits([])), 350)
    return () => clearTimeout(t)
  }, [q])

  const open = (cid: string) => {
    setQ("")
    setHits([])
    navigate({ view: "company", id: cid })
  }
  const toggleWatch = async () => {
    if (!c) return
    const watch = await api.companyAction<CompanyHome["watch"]>("watch", { id: c.id, label: `${c.market === "tw" ? c.code : c.symbol} ${c.name}`, on: !c.watched })
    setHome((h) => (h ? { ...h, watch } : h))
    setC({ ...c, watched: !c.watched })
  }
  const ask = async (ref: string) => {
    if (!c) return
    setAsking(ref)
    try {
      await api.companyAction<CompanySummary>("summarize", { id: c.id, ref })
      setC(await api.company(c.id))
    } catch (e) {
      toast.error("AI 摘要失敗", { description: (e as Error).message })
    } finally {
      setAsking(null)
    }
  }

  if (!home) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1400px] gap-4 px-4 py-5 sm:px-6 xl:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Win code="SEARCH" title="找公司">
            <div className="relative">
              <label className="flex items-center gap-2">
                <MagnifyingGlassIcon className="size-4 shrink-0 text-[rgb(219_232_255/0.5)]" />
                <input className="hud-input w-full" placeholder="2330、台積電、NVIDIA、AAPL" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
              {hits.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto border border-[rgb(94_203_255/0.4)] bg-[rgb(6_16_32/0.97)] py-1">
                  {hits.map((h) => (
                    <li key={h.id}>
                      <button type="button" onClick={() => open(h.id)} className="flex w-full items-baseline gap-2 px-3 py-1.5 text-left hover:bg-[rgb(94_203_255/0.12)]">
                        <span className="min-w-0 flex-1 truncate text-[13px]">{h.label}</span>
                        <span className="shrink-0 text-[11px] text-[rgb(219_232_255/0.45)]">{h.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {QUICK.map((x) => <a key={x.id} href={href({ view: "company", id: x.id })} className="hud-slot px-2 py-0.5 text-[12px]">{x.label}</a>)}
            </div>
          </Win>
          <Win code="WATCHLIST" title="追蹤清單">
            {home.watch.length ? (
              <ul className="space-y-1">
                {home.watch.map((w) => (
                  <li key={w.id}><a href={href({ view: "company", id: w.id })} className={cn("hud-slot block px-2.5 py-1.5 text-[13px]", c?.id === w.id && "on")}>{w.label}</a></li>
                ))}
              </ul>
            ) : <p className="text-[12.5px] text-[rgb(219_232_255/0.5)]">打開公司後按 ☆ 加入。</p>}
          </Win>
          <Win code="SETTINGS" title="資料來源設定" aside={<button type="button" onClick={() => setSettings((v) => !v)} className="sys-label hover:text-white">{settings ? "close" : "edit"}</button>}>
            {settings ? <Settings home={home} onSaved={(h) => { setHome(h); setSettings(false); if (c) load(c.id) }} /> : (
              <p className="text-[12px] leading-relaxed text-[rgb(219_232_255/0.55)]">
                台股：證交所／櫃買中心開放資料、電子資料查詢作業。美股：SEC EDGAR。SEC 原文 AI 摘要：{home.sec_ready ? "已設定" : "未設定"}
              </p>
            )}
          </Win>
        </div>

        <div className="min-w-0 space-y-4">
          {loading && <Skeleton className="h-64 bg-subtle" />}
          {!loading && !c && (
            <Win code="PRIMARY SOURCES" title="企業研究：只看第一手資料">
              <div className="space-y-3 text-[13.5px] leading-relaxed text-[rgb(219_232_255/0.75)]">
                <p>這裡的資料都直接來自公司申報給主管機關的文件，不經媒體或分析師轉述：</p>
                <ul className="list-disc space-y-1 pl-5">
                  <li><b>台股</b>：月營收（含公司自己寫的增減說明）、季報損益與資產負債、股利、重大訊息、年報與財報電子書。</li>
                  <li><b>美股</b>：SEC 申報清單（10-K 年報、10-Q 季報、8-K 重大事件與財報新聞稿、委託書、內部人申報）與年度財務數字。</li>
                  <li>任何一份公告或申報都可以按「AI 摘要」，AI 只根據原文整理重點與關鍵數字，並存進 <code>AI/來源摘要/企業/</code>，附原文連結。</li>
                </ul>
                <p className="text-[rgb(219_232_255/0.55)]">從左邊搜尋或點一家公司開始。</p>
              </div>
            </Win>
          )}
          {!loading && c && (
            <>
              <Win code={c.market === "tw" ? `TWSE · ${c.board}` : "SEC EDGAR"} title={c.full_name}
                aside={<button type="button" onClick={toggleWatch} className="flex items-center gap-1 text-[12.5px] text-[rgb(255_210_120)] hover:text-white"><StarIcon weight={c.watched ? "fill" : "regular"} className="size-4" />{c.watched ? "追蹤中" : "追蹤"}</button>}>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <p className="sys-glow-text text-[26px] font-semibold">{c.name}</p>
                  <p className="font-mono text-[14px] text-[rgb(94_203_255)]">{c.market === "tw" ? c.code : c.symbol}</p>
                  {quote && (
                    <p className="font-mono text-[15px]">
                      {quote.price.toLocaleString()} <span className="text-[11px] text-[rgb(219_232_255/0.45)]">{quote.currency}</span>
                      {quote.prev ? <span className={cn("ml-2", tone(quote.price - quote.prev))}>{signed((quote.price / quote.prev - 1) * 100, 2)}</span> : null}
                    </p>
                  )}
                  {c.symbol && <a href={href({ view: "quant" })} className="text-[12px] text-[rgb(219_232_255/0.5)] hover:text-white">到策略回測 →</a>}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12.5px] md:grid-cols-3">
                  {Object.entries(c.profile).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="min-w-0"><dt className="text-[rgb(219_232_255/0.45)]">{k}</dt><dd className="truncate" title={v}>{k === "實收資本額" && /^\d+$/.test(v) ? `${(Number(v) / 1e8).toLocaleString()} 億元` : v}</dd></div>
                  ))}
                </dl>
              </Win>
              {c.market === "tw" ? (
                <Tw c={c} busy={busy} ask={ask} asking={asking} />
              ) : (
                <Us c={c} busy={busy} ask={ask} asking={asking} onSettings={() => setSettings(true)} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
