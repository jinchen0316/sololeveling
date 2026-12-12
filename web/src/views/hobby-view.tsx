import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowSquareOutIcon, MagnifyingGlassIcon, PlusIcon, SparkleIcon, StarIcon, XIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { toast } from "sonner"
import { CarXray, DRIVE_LABEL, PARTS, type Drive } from "@/components/car-xray"
import { KnowledgeMap } from "@/components/knowledge-map"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import { api, type CarNews, type HobbyCompare, type HobbyDomain, type HobbyEntry, type HobbyThumb, type HobbyView } from "@/lib/api"
import { renderMarkdown } from "@/lib/markdown"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"
import { ConceptPanel } from "@/views/hardknow-view"

const WIKI_NOTE = "資料來源：維基百科（CC BY-SA 4.0）。規格以原廠公布為準。"
const DRINK_NOTE = "資料來源：維基百科（CC BY-SA 4.0）。"

function Card({ label, title, thumb, saved, onOpen }: { label: string; title: string; thumb?: HobbyThumb; saved: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="group text-left">
      <div className="relative aspect-[4/3] overflow-hidden border border-[rgb(94_203_255/0.2)] bg-[rgb(10_26_46)] transition-colors group-hover:border-[rgb(94_203_255/0.6)]">
        {thumb?.thumb ? (
          <img src={thumb.thumb} alt={label} loading="lazy" className="size-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.04]" />
        ) : (
          <div className="grid size-full place-items-center text-[12px] text-[rgb(219_232_255/0.3)]">{thumb ? "沒有圖片" : "載入中…"}</div>
        )}
        {saved && <StarIcon weight="fill" className="absolute top-1.5 right-1.5 size-4 text-[rgb(255_210_120)] drop-shadow" />}
      </div>
      <p className="mt-1.5 truncate text-[13.5px] font-medium">{label}</p>
      <p className="truncate text-[11.5px] text-[rgb(219_232_255/0.5)]">{thumb?.description || title}</p>
    </button>
  )
}

function Detail({ domain, title, view, onChange, onClose }: {
  domain: HobbyDomain
  title: string
  view: HobbyView
  onChange: (v: HobbyView) => void
  onClose: () => void
}) {
  const [e, setE] = useState<HobbyEntry | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    setE(null)
    setErr(null)
    api.hobbyEntry(title).then(setE, (x: Error) => setErr(x.message))
  }, [title])
  const toggle = async (kind: "compare" | "saved") => {
    try {
      onChange(await api.hobbyToggle(domain, kind, title))
    } catch (x) {
      toast.error((x as Error).message)
    }
  }
  const saved = view.saved.includes(title)
  const comparing = view.compare.includes(title)
  const noSpecs = domain === "car" && e && !e.infobox.some((r) => r.label === "引擎" || r.label === "電動馬達")

  return (
    <div className="p-6">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="sys-glow-text text-[21px] leading-tight font-semibold">{e?.zh_title || title}</p>
          <p className="mt-0.5 text-[12.5px] text-[rgb(219_232_255/0.5)]">{e ? `${e.title}${e.description ? ` · ${e.description}` : ""}` : title}</p>
        </div>
        <button type="button" onClick={onClose} className="hud-icon" aria-label="關閉"><XIcon className="size-4" /></button>
      </div>
      {err && <p className="mt-6 text-[13px] text-[rgb(255_170_120)]">{err}</p>}
      {!e && !err && <Skeleton className="mt-6 h-72 bg-subtle" />}
      {e && (
        <>
          {e.image && <img src={e.image} alt={e.zh_title || e.title} className="mt-4 max-h-64 w-full border border-[rgb(94_203_255/0.2)] object-contain bg-[rgb(10_26_46)]" />}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => toggle("saved")} className={cn("hud-slot flex items-center gap-1.5 px-3 py-1 text-[13px]", saved && "on")}>
              <StarIcon weight={saved ? "fill" : "regular"} className="size-4" />{saved ? "已收藏" : "收藏"}
            </button>
            {domain === "car" && (
              <button type="button" onClick={() => toggle("compare")} className={cn("hud-slot flex items-center gap-1.5 px-3 py-1 text-[13px]", comparing && "on")}>
                <PlusIcon className="size-4" />{comparing ? "已在比較清單" : `加入比較（${view.compare.length}/4）`}
              </button>
            )}
          </div>
          <p className="mt-4 text-[13.5px] leading-relaxed text-[rgb(219_232_255/0.85)]">{e.summary_zh || e.summary_en}</p>
          {!e.summary_zh && <p className="mt-1 text-[11.5px] text-[rgb(219_232_255/0.4)]">中文維基沒有這個條目，顯示英文摘要。</p>}
          {e.infobox.length > 0 && (
            <dl className="mt-5 divide-y divide-[rgb(94_203_255/0.12)] border-y border-[rgb(94_203_255/0.12)]">
              {e.infobox.map((r, i) => (
                <div key={`${r.key}-${i}`} className="grid grid-cols-[7.5em_1fr] gap-3 py-1.5 text-[12.5px]">
                  <dt className="text-[rgb(219_232_255/0.5)]">{r.label}</dt>
                  <dd className="leading-relaxed break-words">{r.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {noSpecs && <p className="mt-3 text-[12px] text-[rgb(255_210_120/0.85)]">這是車系總覽頁，沒有詳細規格。搜尋特定世代（例如「Toyota RAV4 (XA50)」「Porsche 911 (992)」）可以看到引擎、尺寸等數據。</p>}
          <div className="mt-4 flex flex-wrap gap-4 text-[12.5px]">
            {e.zh_url && <a href={e.zh_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[rgb(94_203_255)] hover:text-white"><ArrowSquareOutIcon className="size-3.5" />中文維基</a>}
            {e.url && <a href={e.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[rgb(94_203_255)] hover:text-white"><ArrowSquareOutIcon className="size-3.5" />英文維基</a>}
          </div>
          <p className="mt-4 text-[11px] text-[rgb(219_232_255/0.35)]">{domain === "car" ? WIKI_NOTE : DRINK_NOTE}</p>
        </>
      )}
    </div>
  )
}

/** 車款圖鑑 / 酒款圖鑑: browse a catalog or search Wikipedia; open an entry for its specs and summary. */
export function EncyclopediaView({ domain, openTitle }: { domain: HobbyDomain; openTitle?: string }) {
  const [v, setV] = useState<HobbyView | null>(null)
  const [group, setGroup] = useState<string | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, HobbyThumb>>({})
  const [open, setOpen] = useState<string | null>(openTitle ?? null)
  useEffect(() => setOpen(openTitle ?? null), [openTitle])
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<{ title: string; label: string }[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    api.hobby(domain).then((x) => { setV(x); setGroup(x.groups[0]?.name ?? null) }, (e: Error) => toast.error(e.message))
  }, [domain])

  const items = useMemo(() => {
    if (!v) return []
    if (group === "收藏") return v.saved.map((t) => ({ title: t, label: thumbs[t]?.title ?? t }))
    return v.groups.find((g) => g.name === group)?.items ?? []
  }, [v, group, thumbs])

  useEffect(() => {
    const need = items.map((i) => i.title).filter((t) => !thumbs[t])
    if (!need.length) return
    api.hobbyThumbs(need).then((r) => setThumbs((t) => ({ ...t, ...r })), () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  const search = async () => {
    if (!q.trim()) return
    setSearching(true)
    try {
      const r = await api.hobbySearch(q)
      setHits(r)
      if (!r.length) toast("維基百科找不到相關條目")
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSearching(false)
    }
  }

  if (!v) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  const isCar = domain === "car"

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1300px] space-y-4 px-4 py-5 sm:px-6">
        <Win code={isCar ? "CAR INDEX" : "DRINK INDEX"} title={isCar ? "車款圖鑑" : "酒款圖鑑"}
          aside={isCar && v.compare.length > 0 && <a href={href({ view: "carcompare" })} className="text-[12.5px] text-[rgb(94_203_255)] hover:text-white">比較清單 {v.compare.length} 台 →</a>}>
          <form onSubmit={(e) => { e.preventDefault(); search() }} className="flex gap-2">
            <label className="flex flex-1 items-center gap-2">
              <MagnifyingGlassIcon className="size-4 shrink-0 text-[rgb(219_232_255/0.5)]" />
              <input className="hud-input w-full" value={q} onChange={(e) => setQ(e.target.value)}
                placeholder={isCar ? "搜尋任何車款：Porsche 911、保時捷、Toyota RAV4 (XA50)…" : "搜尋任何酒：Pinot noir、山崎、Lagavulin、Champagne…"} />
            </label>
            <button type="submit" className="hud-slot px-4 text-[13px]" disabled={searching}>{searching ? "搜尋中…" : "搜尋維基百科"}</button>
          </form>
          {hits.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {hits.map((h) => <button key={h.title} type="button" onClick={() => setOpen(h.title)} className="sys-badge px-2 py-1 text-[12.5px] hover:text-white">{h.label}</button>)}
              <button type="button" onClick={() => setHits([])} className="px-2 text-[12px] text-[rgb(219_232_255/0.45)] hover:text-white">清除</button>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[rgb(94_203_255/0.2)] pt-3">
            {[...v.groups.map((g) => g.name), "收藏"].map((g) => (
              <button key={g} type="button" onClick={() => setGroup(g)} className={cn("hud-slot px-3 py-1 text-[13px]", group === g && "on")}>
                {g === "收藏" ? `★ 收藏 ${v.saved.length}` : g}
              </button>
            ))}
          </div>
          {items.length ? (
            <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-4 gap-y-5">
              {items.map((it) => <Card key={it.title} {...it} thumb={thumbs[it.title]} saved={v.saved.includes(it.title)} onOpen={() => setOpen(it.title)} />)}
            </div>
          ) : (
            <p className="py-10 text-center text-[13px] text-[rgb(219_232_255/0.5)]">還沒有收藏。打開任何條目按「收藏」。</p>
          )}
          <p className="mt-5 text-[11px] text-[rgb(219_232_255/0.35)]">{isCar ? WIKI_NOTE : DRINK_NOTE}</p>
        </Win>
      </div>
      <Sheet open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[520px] [&>button]:hidden">
          {open && <Detail key={open} domain={domain} title={open} view={v} onChange={setV} onClose={() => setOpen(null)} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** Up to four cars side by side, on the same spec rows. */
export function CarCompareView() {
  const [c, setC] = useState<HobbyCompare | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = useCallback(() => api.hobbyCompare().then(setC, (e: Error) => setErr(e.message)), [])
  useEffect(() => {
    load()
  }, [load])
  const remove = async (title: string) => {
    await api.hobbyToggle("car", "compare", title)
    load()
  }
  if (err) return <p className="p-8 text-[13px] text-[rgb(255_170_120)]">{err}</p>
  if (!c) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1300px] px-4 py-5 sm:px-6">
        <Win code="COMPARE" title="車款比較">
          {c.cars.length < 2 ? (
            <p className="py-12 text-center text-[13.5px] text-[rgb(219_232_255/0.6)]">
              在<a href={href({ view: "cars" })} className="mx-1 text-[rgb(94_203_255)] hover:text-white">車款圖鑑</a>打開車款，按「加入比較」。至少兩台、最多四台。
              {c.cars.length === 1 && <><br />目前清單：{c.cars[0].zh_title || c.cars[0].title}</>}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed text-[12.5px]">
                <thead>
                  <tr>
                    <th className="w-28" />
                    {c.cars.map((car) => (
                      <th key={car.title} className="px-2 pb-3 text-left align-bottom font-normal">
                        {car.thumb && <img src={car.thumb} alt="" className="mb-2 h-36 w-full border border-[rgb(94_203_255/0.2)] object-cover" />}
                        <div className="flex items-start gap-1">
                          <a href={car.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 text-[14px] font-semibold hover:text-[rgb(94_203_255)]">{car.zh_title || car.title}</a>
                          <button type="button" onClick={() => remove(car.title)} className="text-[rgb(219_232_255/0.4)] hover:text-white" aria-label="移出比較"><XIcon className="size-3.5" /></button>
                        </div>
                        {car.zh_title && <p className="text-[11px] text-[rgb(219_232_255/0.45)]">{car.title}</p>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.label} className="border-t border-[rgb(94_203_255/0.12)] align-top">
                      <td className="py-2 pr-2 text-[rgb(219_232_255/0.5)]">{r.label}</td>
                      {r.values.map((val, i) => <td key={i} className="px-2 py-2 leading-relaxed">{val || <span className="text-[rgb(219_232_255/0.3)]">—</span>}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-4 text-[11px] text-[rgb(219_232_255/0.35)]">{WIKI_NOTE} 車系總覽頁通常沒有引擎與尺寸，比較時建議選特定世代的條目。</p>
        </Win>
      </div>
    </div>
  )
}

/** The car / drink knowledge map, with the same concept explainer as 書庫. */
export function HobbyKnowledgeView({ domain, vaultName }: { domain: "car" | "drink"; vaultName: string }) {
  const [trail, setTrail] = useState<{ name: string; context: string }[]>([])
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6">
        <KnowledgeMap domain={domain} onExplain={(name, context) => setTrail([{ name, context: `${domain === "car" ? "汽車" : "酒類"}：${context}` }])} />
      </div>
      <Sheet open={trail.length > 0} onOpenChange={(o) => !o && setTrail([])}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[520px]">
          <ConceptPanel trail={trail} setTrail={setTrail} vaultName={vaultName} onChanged={() => window.dispatchEvent(new Event("focus"))} />
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** 車壇新聞: Chinese and English car news feeds; any article can be summarized by AI. */
export function CarNewsView({ busy }: { busy: boolean }) {
  const [items, setItems] = useState<CarNews[] | null>(null)
  const [lang, setLang] = useState<"all" | "zh" | "en">("all")
  const [asking, setAsking] = useState<string | null>(null)
  const load = useCallback(() => api.carNews().then(setItems, (e: Error) => toast.error(e.message)), [])
  useEffect(() => {
    load()
  }, [load])
  const ask = async (link: string) => {
    setAsking(link)
    try {
      await api.carNewsSummarize(link)
      notify("已摘要並存到 AI/來源摘要/車壇/")
      load()
    } catch (e) {
      toast.error("AI 摘要失敗", { description: (e as Error).message })
    } finally {
      setAsking(null)
    }
  }
  if (!items) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  const shown = items.filter((x) => lang === "all" || x.lang === lang)
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1000px] px-4 py-5 sm:px-6">
        <Win code="AUTO NEWS" title="車壇新聞" aside={
          <div className="flex gap-1">
            {(["all", "zh", "en"] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={cn("hud-slot px-2.5 py-0.5 text-[12px]", lang === l && "on")}>{l === "all" ? "全部" : l === "zh" ? "中文" : "英文"}</button>
            ))}
          </div>
        }>
          <ul className="divide-y divide-[rgb(94_203_255/0.12)]">
            {shown.map((x) => (
              <li key={x.link} className="py-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <a href={x.link} target="_blank" rel="noreferrer" className="text-[14px] leading-snug hover:text-[rgb(94_203_255)]">{x.title}</a>
                    <p className="mt-0.5 text-[11.5px] text-[rgb(219_232_255/0.45)]">{x.source} · {x.date.slice(0, 16).replace("T", " ")}</p>
                    {x.desc && <p className="mt-1 line-clamp-2 text-[12.5px] text-[rgb(219_232_255/0.6)]">{x.desc}</p>}
                  </div>
                  {!x.summary && (
                    <button type="button" onClick={() => ask(x.link)} disabled={busy || asking !== null}
                      className="flex shrink-0 items-center gap-1 text-[12px] text-[rgb(94_203_255)] hover:text-white disabled:opacity-40">
                      {asking === x.link ? <ThinkingOrb state="composing" size={20} theme="auto" /> : <SparkleIcon className="size-3.5" />}AI 摘要
                    </button>
                  )}
                </div>
                {x.summary && (
                  <div className="mt-2 border-l-2 border-[rgb(94_203_255/0.6)] bg-[rgb(94_203_255/0.04)] px-4 py-3">
                    <div className="prose-agent text-[13px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(x.summary.text) }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[11px] text-[rgb(219_232_255/0.35)]">來源：Google 新聞（中文）、Carscoops、Motor1、The Drive。每小時更新一次。</p>
        </Win>
      </div>
    </div>
  )
}

/** 汽車知識: an X-ray of a car — hover or tap a component to see what it does — plus the topic map. */
export function CarKnowledgeView({ vaultName }: { vaultName: string }) {
  const [tab, setTab] = useState<"xray" | "map">("xray")
  const [drive, setDrive] = useState<Drive>("ice")
  const [sel, setSel] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [trail, setTrail] = useState<{ name: string; context: string }[]>([])
  const parts = PARTS[drive]
  const shown = sel ?? pinned
  const part = shown ? parts[shown] : null
  const explain = (name: string, context: string) => setTrail([{ name, context }])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {(["xray", "map"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={cn("hud-slot px-3 py-1 text-[13px]", tab === t && "on")}>{t === "xray" ? "透視圖" : "主題地圖"}</button>
          ))}
          {tab === "xray" && (
            <>
              <span className="mx-2 h-4 w-px bg-[rgb(94_203_255/0.3)]" />
              {(Object.keys(DRIVE_LABEL) as Drive[]).map((dv) => (
                <button key={dv} type="button" onClick={() => { setDrive(dv); setPinned(null); setSel(null) }}
                  className={cn("hud-slot px-3 py-1 text-[13px]", drive === dv && "on")}>{DRIVE_LABEL[dv]}</button>
              ))}
            </>
          )}
        </div>

        {tab === "map" ? (
          <KnowledgeMap domain="car" onExplain={(name, context) => explain(name, `汽車：${context}`)} />
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Win code="X-RAY" title={`${DRIVE_LABEL[drive]}透視圖`} aside={<span className="text-[12px] text-[rgb(219_232_255/0.5)]">滑過元件看名稱，點一下看介紹</span>}>
              <CarXray drive={drive} selected={pinned} onSelect={(id, pin) => { if (pin) setPinned(id === pinned ? null : id); else setSel(id) }} />
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[rgb(94_203_255/0.2)] pt-3">
                {Object.entries(parts).map(([id, p]) => (
                  <button key={id} type="button" onClick={() => setPinned(id === pinned ? null : id)}
                    className={cn("hud-slot px-2.5 py-0.5 text-[12.5px]", pinned === id && "on")}>{p.name}</button>
                ))}
              </div>
            </Win>
            <div className="space-y-4">
              {part ? (
                <Win code="COMPONENT" title={part.en} aside={pinned && <button type="button" onClick={() => setPinned(null)} className="sys-label hover:text-white">unpin</button>}>
                  <p className="sys-glow-text text-[22px] font-semibold">{part.name}</p>
                  <p className="mt-2 text-[14px] leading-relaxed">{part.does}</p>
                  <p className="sys-label mt-4 mb-1">how it works</p>
                  <p className="text-[13.5px] leading-relaxed text-[rgb(219_232_255/0.85)]">{part.how}</p>
                  <p className="sys-label mt-4 mb-1">care</p>
                  <p className="text-[13px] leading-relaxed text-[rgb(219_232_255/0.75)]">{part.care}</p>
                  {part.fact && <p className="mt-4 border-l-2 border-[rgb(255_210_120/0.7)] pl-3 text-[12.5px] leading-relaxed text-[rgb(255_225_170/0.9)]">{part.fact}</p>}
                  <button type="button" onClick={() => explain(part.topic, `汽車元件「${part.name}」（${DRIVE_LABEL[drive]}）`)}
                    className="hud-slot mt-4 flex items-center gap-1.5 px-3 py-1.5 text-[13px] text-[rgb(94_203_255)]">
                    <SparkleIcon className="size-4" />深入了解「{part.topic}」（AI 解說）
                  </button>
                </Win>
              ) : (
                <Win code="GUIDE" title="怎麼看">
                  <div className="space-y-2 text-[13px] leading-relaxed text-[rgb(219_232_255/0.75)]">
                    <p>這是一台轎車的側面透視圖，車頭朝左。把滑鼠移到裡面的元件上會亮起並顯示名稱，點一下就固定在右邊看詳細介紹。</p>
                    <p>上方可以切換<b>燃油車、油電車、電動車</b>，比較三種車的內部差在哪裡：電動車沒有引擎和變速箱，車底是一整片電池。</p>
                    <p>每個元件都可以按「深入了解」產生 AI 解說；懂了就標記，「主題地圖」上的進度會一起亮起來。</p>
                  </div>
                </Win>
              )}
            </div>
          </div>
        )}
      </div>
      <Sheet open={trail.length > 0} onOpenChange={(o) => !o && setTrail([])}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[520px]">
          <ConceptPanel trail={trail} setTrail={setTrail} vaultName={vaultName} onChanged={() => window.dispatchEvent(new Event("focus"))} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
