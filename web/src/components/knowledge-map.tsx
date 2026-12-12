import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { forceCollide } from "d3-force-3d"
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from "react-force-graph-2d"
import { BookOpenTextIcon, CheckCircleIcon, MagnifyingGlassIcon, SparkleIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Bar, Win } from "@/components/world-ui"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

export type Topic = {
  id: string; field: string; area: string; level: string; prereqs: string[]; unlocks: string[]
  known: boolean; explained: boolean; ready: boolean
}
export type Curriculum = {
  topics: Topic[]
  fields: { name: string; areas: string[]; total: number; known: number; ready: string[] }[]
  resources: Record<string, string[]>
  levels: string[]
}
type N = NodeObject<Topic & { ghost: boolean; color: string }>
type E = LinkObject<N>

// Distinct, readable hues on the dark map (one per area, in fixed order).
const PALETTE = ["#5ecbff", "#ffb45c", "#6fe6a6", "#c49bff", "#ff7d8e", "#f5e06e", "#7aa7ff", "#5fe0d0"]

// `ready`: the box only exists once the data has loaded, so measure again then.
function useSize(el: React.RefObject<HTMLDivElement | null>, ready: boolean) {
  const [s, setS] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!ready || !el.current) return
    const ro = new ResizeObserver(([e]) => setS({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el.current)
    return () => ro.disconnect()
  }, [el, ready])
  return s
}

export function KnowledgeMap({ onExplain, domain = "science" }: { onExplain: (name: string, context: string) => void; domain?: "science" | "car" | "drink" }) {
  const [c, setC] = useState<Curriculum | null>(null)
  const [field, setField] = useState(domain === "car" ? "動力系統" : domain === "drink" ? "葡萄酒" : "數學")
  const [area, setArea] = useState("all")
  const [q, setQ] = useState("")
  const [sel, setSel] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const fg = useRef<ForceGraphMethods<N, E> | undefined>(undefined)

  const load = useCallback(() => api.curriculum(domain).then(setC, (e: Error) => toast.error("無法讀取知識地圖", { description: e.message })), [domain])
  useEffect(() => {
    load()
    window.addEventListener("focus", load)
    return () => window.removeEventListener("focus", load)
  }, [load])

  const size = useSize(box, Boolean(c))
  const f = c?.fields.find((x) => x.name === field)
  const color = useMemo(() => Object.fromEntries((f?.areas ?? []).map((a, i) => [a, PALETTE[i % PALETTE.length]])), [f])
  const byId = useMemo(() => Object.fromEntries((c?.topics ?? []).map((t) => [t.id, t])), [c])

  // This field's topics, plus prerequisites from other fields as dim "ghost" nodes.
  const graph = useMemo(() => {
    if (!c) return { nodes: [] as N[], links: [] as E[] }
    const mine = c.topics.filter((t) => t.field === field && (area === "all" || t.area === area))
    const ids = new Set(mine.map((t) => t.id))
    const ghosts = new Set<string>()
    for (const t of mine) for (const p of t.prereqs) if (!ids.has(p)) ghosts.add(p)
    const nodes: N[] = [
      ...mine.map((t) => ({ ...t, ghost: false, color: color[t.area] ?? "#5ecbff" })),
      ...[...ghosts].map((g) => ({ ...byId[g], ghost: true, color: "#6a7d9c" })),
    ]
    const links: E[] = mine.flatMap((t) => t.prereqs.map((p) => ({ source: p, target: t.id }) as E))
    return { nodes, links }
  }, [c, field, area, color, byId])

  // Spread nodes apart vertically (the DAG fixes x by depth) so labels have room.
  useEffect(() => {
    setSel(null)
    const g = fg.current
    if (!g) return
    g.d3Force("charge")?.strength(-260)
    g.d3Force("collide", forceCollide(26) as never)
    g.d3ReheatSimulation()
  }, [field, area, size.w])

  const hit = q.trim() ? new Set(graph.nodes.filter((n) => String(n.id).includes(q.trim())).map((n) => String(n.id))) : null
  const selected = sel ? byId[sel] : null

  const draw = useCallback(
    (n: N, ctx: CanvasRenderingContext2D, scale: number) => {
      const x = n.x ?? 0
      const y = n.y ?? 0
      const r = n.ghost ? 3.5 : 4.5 + Math.min(4, n.unlocks.length)
      const dim = (hit && !hit.has(String(n.id))) || n.ghost
      ctx.globalAlpha = dim ? 0.35 : 1
      if (n.ready && !n.ghost) {  // ready to learn next: a soft halo
        ctx.beginPath()
        ctx.arc(x, y, r + 4, 0, Math.PI * 2)
        ctx.fillStyle = "rgba(255, 210, 120, 0.25)"
        ctx.fill()
      }
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = n.known ? n.color : "rgba(5, 10, 21, 0.9)"
      ctx.fill()
      ctx.lineWidth = n.id === sel ? 2.4 : 1.4
      ctx.strokeStyle = n.id === sel ? "#ffffff" : n.ready ? "#ffd278" : n.color
      ctx.setLineDash(n.explained || n.known ? [] : [2, 1.5])
      ctx.stroke()
      ctx.setLineDash([])
      if (scale > 0.45 || n.id === sel || hit?.has(String(n.id))) {
        const fs = Math.max(3.5, 12 / Math.max(scale, 1))
        ctx.font = `${fs}px "Geist Variable", "Microsoft JhengHei", sans-serif`
        ctx.fillStyle = n.ghost ? "rgba(219,232,255,0.5)" : "rgba(219,232,255,0.92)"
        ctx.textAlign = "center"
        ctx.textBaseline = "top"
        ctx.fillText(String(n.id), x, y + r + 2)
      }
      ctx.globalAlpha = 1
    },
    [hit, sel],
  )

  const toggleKnown = async (t: Topic) => {
    await api.setKnown(t.id, !t.known).catch((e: Error) => toast.error(e.message))
    load()
  }

  if (!c || !f) return <Skeleton className="h-[600px] bg-subtle" />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {c.fields.map((x) => (
          <button key={x.name} type="button" onClick={() => { setField(x.name); setArea("all") }} className={cn("hud-slot px-4 py-2 text-[14px]", field === x.name && "on")}>
            {x.name}
            <span className="ml-2 font-mono text-[11px] opacity-70">{x.known}/{x.total}</span>
          </button>
        ))}
        <span className="flex-1" />
        <span className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 opacity-50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="找主題" className="hud-input h-8 w-44 pl-8" />
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Win code="KNOWLEDGE MAP" title={`${field}知識地圖 · 從左到右是先後順序`} className="flex flex-col">
          <div className="mb-3 flex flex-wrap gap-1">
            <button type="button" onClick={() => setArea("all")} className={cn("h-7 px-2.5 text-[12px]", area === "all" ? "bg-[rgb(94_203_255/0.15)] text-white" : "text-[rgb(219_232_255/0.6)] hover:text-white")}>全部</button>
            {f.areas.map((a) => (
              <button key={a} type="button" onClick={() => setArea(a)} className={cn("flex h-7 items-center gap-1.5 px-2.5 text-[12px]", area === a ? "bg-[rgb(94_203_255/0.15)] text-white" : "text-[rgb(219_232_255/0.6)] hover:text-white")}>
                <i className="inline-block size-2 rounded-full" style={{ background: color[a] }} />
                {a}
              </button>
            ))}
          </div>
          <div ref={box} className="hud-map relative h-[560px] overflow-hidden border border-[rgb(94_203_255/0.15)]">
            {size.w > 0 && (
              <ForceGraph2D<N, E>
                ref={fg}
                width={size.w}
                height={size.h}
                graphData={graph}
                dagMode="lr"
                dagLevelDistance={120}
                nodeId="id"
                nodeCanvasObject={draw}
                nodePointerAreaPaint={(n, col, ctx) => {
                  ctx.fillStyle = col
                  ctx.beginPath()
                  ctx.arc(n.x ?? 0, n.y ?? 0, 9, 0, Math.PI * 2)
                  ctx.fill()
                }}
                linkColor={(l) => {
                  const s = typeof l.source === "object" ? (l.source as N).id : l.source
                  const t = typeof l.target === "object" ? (l.target as N).id : l.target
                  return sel && (s === sel || t === sel) ? "rgba(255,255,255,0.75)" : "rgba(94,203,255,0.22)"
                }}
                linkWidth={(l) => {
                  const s = typeof l.source === "object" ? (l.source as N).id : l.source
                  const t = typeof l.target === "object" ? (l.target as N).id : l.target
                  return sel && (s === sel || t === sel) ? 1.6 : 0.8
                }}
                linkDirectionalArrowLength={3}
                linkDirectionalArrowRelPos={0.95}
                linkDirectionalArrowColor={() => "rgba(94,203,255,0.5)"}
                onNodeClick={(n) => setSel(String(n.id))}
                onBackgroundClick={() => setSel(null)}
                cooldownTicks={160}
                onEngineStop={() => fg.current?.zoomToFit(400, 30)}
                d3VelocityDecay={0.35}
                backgroundColor="rgba(0,0,0,0)"
              />
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[rgb(219_232_255/0.55)]">
            <span><i className="mr-1 inline-block size-2.5 rounded-full bg-[rgb(94_203_255)] align-middle" />實心＝懂了</span>
            <span><i className="mr-1 inline-block size-2.5 rounded-full border border-[rgb(255_210_120)] align-middle" />金框＝先備都懂了，下一步可以學</span>
            <span><i className="mr-1 inline-block size-2.5 rounded-full border border-dashed border-[rgb(94_203_255)] align-middle" />虛線＝還沒看過解說</span>
            <span>灰色＝其他學科的先備</span>
            <span className="ml-auto">捲動縮放、拖曳移動</span>
          </div>
        </Win>

        <div className="space-y-4">
          {selected ? (
            <Win code="TOPIC" title={selected.area}>
              <p className="sys-glow-text text-[18px] font-semibold">{selected.id}</p>
              <p className="mt-1 text-[12px] text-[rgb(219_232_255/0.6)]">
                {selected.field} · {selected.area} · {selected.level}
                {selected.known ? " · 已懂" : selected.ready ? " · 可以學了" : ""}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => onExplain(selected.id, `${selected.field}／${selected.area}，${selected.level}程度`)}>
                  <SparkleIcon />
                  {selected.explained ? "看解說" : "產生解說"}
                </Button>
                <Button size="sm" variant={selected.known ? "secondary" : "outline"} onClick={() => toggleKnown(selected)}>
                  <CheckCircleIcon />
                  {selected.known ? "已標記懂了" : "我懂了"}
                </Button>
              </div>
              {selected.prereqs.length > 0 && (
                <div className="mt-4">
                  <p className="sys-label mb-1.5">要先懂</p>
                  <div className="flex flex-wrap gap-1">
                    {selected.prereqs.map((p) => (
                      <button key={p} type="button" onClick={() => { if (byId[p].field !== field) setField(byId[p].field); setSel(p) }}
                        className={cn("sys-badge px-2 py-0.5 text-[12px]", byId[p]?.known && "opacity-50 line-through")}>{p}</button>
                    ))}
                  </div>
                </div>
              )}
              {selected.unlocks.length > 0 && (
                <div className="mt-3">
                  <p className="sys-label mb-1.5">學完可以接著學</p>
                  <div className="flex flex-wrap gap-1">
                    {selected.unlocks.map((p) => (
                      <button key={p} type="button" onClick={() => { if (byId[p].field !== field) setField(byId[p].field); setSel(p) }} className="sys-badge px-2 py-0.5 text-[12px]">{p}</button>
                    ))}
                  </div>
                </div>
              )}
              {(c.resources[selected.area] ?? []).length > 0 && (
                <div className="mt-4 border-t border-[rgb(94_203_255/0.2)] pt-3">
                  <p className="sys-label mb-1.5 flex items-center gap-1.5"><BookOpenTextIcon className="size-3.5" />where to study</p>
                  <ul className="space-y-1 text-[12.5px] text-[rgb(219_232_255/0.75)]">
                    {c.resources[selected.area].map((r) => <li key={r}>· {r}</li>)}
                  </ul>
                </div>
              )}
            </Win>
          ) : (
            <Win code="GUIDE" title="怎麼用">
              <p className="text-[13px] leading-relaxed text-[rgb(219_232_255/0.75)]">
                每個點是一個{domain === "science" ? "大學課程主題" : "主題"}，箭頭從「先備」指向「之後可以學的」。點一下看細節、產生 AI 解說，懂了就標記，地圖會亮起來，並用金框提示下一步可以學什麼。
              </p>
            </Win>
          )}

          <Win code="PROGRESS" title={`${field}進度`}>
            <p className="font-mono text-[13px]"><span className="sys-glow-text text-[20px]">{f.known}</span> / {f.total} 個主題</p>
            <div className="mt-2"><Bar pct={(f.known / f.total) * 100} /></div>
            {f.ready.length > 0 && (
              <>
                <p className="sys-label mt-4 mb-1.5">ready to learn</p>
                <div className="flex flex-wrap gap-1">
                  {f.ready.map((r) => (
                    <button key={r} type="button" onClick={() => { setArea("all"); setSel(r) }} className="sys-badge !border-[rgb(255_210_120/0.7)] px-2 py-0.5 text-[12px]">{r}</button>
                  ))}
                </div>
              </>
            )}
            <div className="mt-4 space-y-1.5">
              {f.areas.map((a) => {
                const ts = c.topics.filter((t) => t.field === field && t.area === a)
                const k = ts.filter((t) => t.known).length
                return (
                  <div key={a} className="flex items-center gap-2 text-[12px]">
                    <i className="inline-block size-2 shrink-0 rounded-full" style={{ background: color[a] }} />
                    <span className="w-24 shrink-0 truncate text-[rgb(219_232_255/0.75)]">{a}</span>
                    <span className="flex-1"><Bar pct={(k / ts.length) * 100} /></span>
                    <span className="w-10 text-right font-mono text-[11px] text-[rgb(219_232_255/0.55)]">{k}/{ts.length}</span>
                  </div>
                )
              })}
            </div>
          </Win>
        </div>
      </div>
    </div>
  )
}
