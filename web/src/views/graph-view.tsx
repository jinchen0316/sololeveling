import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { forceCollide } from "d3-force-3d"
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from "react-force-graph-2d"
import {
  ArrowSquareOutIcon,
  ArrowsInIcon,
  DotsThreeIcon,
  BookOpenTextIcon,
  FirstAidKitIcon,
  GoogleLogoIcon,
  GraphIcon,
  LinkSimpleIcon,
  MagnifyingGlassIcon,
  MicrophoneStageIcon,
  MinusIcon,
  PlusIcon,
  SparkleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, obsidianUrl, type GraphLink, type GraphNode, type VaultStats } from "@/lib/api"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"

type Node = NodeObject<GraphNode & { degree: number }>
type Link = LinkObject<Node, GraphLink>

const OTHER = "其他"
const FIX_PROMPT =
  "執行 vault_health，修復所有斷掉的連結（建立缺少的筆記或修正連結名稱）、為缺少 frontmatter 的筆記補上 frontmatter，並為孤立筆記找到相關筆記建立連結。超過 5 個檔案先列計畫等我確認。"
const linkEnd = (end: Link["source"]) => (typeof end === "object" ? (end as Node).id : String(end))

/** Read the colour tokens the canvas needs; re-read when the theme class flips. */
function usePalette() {
  const read = () => {
    const s = getComputedStyle(document.documentElement)
    const v = (n: string) => s.getPropertyValue(n).trim()
    return {
      series: [v("--series-1"), v("--series-2"), v("--series-3")],
      other: v("--ink-faint"),
      ink: v("--ink"),
      muted: v("--ink-muted"),
      line: v("--line-strong"),
      canvas: v("--canvas"),
      font: `"Geist Variable", "PingFang TC", "Microsoft JhengHei UI", sans-serif`,
    }
  }
  const [palette, setPalette] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setPalette(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => obs.disconnect()
  }, [])
  return palette
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }))
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return { ref, ...size }
}

function NoteList({ title, items, onPick }: { title: string; items: Node[]; onPick: (n: Node) => void }) {
  return (
    <div>
      <h3 className="mb-1.5 text-[12px] font-medium text-ink-faint">
        {title} <span className="tabular-nums">{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="text-[13px] text-ink-faint">沒有</p>
      ) : (
        <ul className="-mx-2">
          {items.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => onPick(n)}
                className={cn(
                  "w-full truncate rounded-sm px-2 py-1 text-left text-[13px] hover:bg-subtle",
                  n.ghost ? "text-ink-faint italic" : "text-ink",
                )}
              >
                {n.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

type Props = { vaultName: string; refreshKey: number; onAsk: (prompt: string, opts?: { google?: boolean }) => void }

export function GraphView({ vaultName, refreshKey, onAsk }: Props) {
  const [data, setData] = useState<{ nodes: GraphNode[]; links: GraphLink[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showSystem, setShowSystem] = useState(false)
  const [showGhosts, setShowGhosts] = useState(true)
  // 我的 = the user's own notes; AI = everything under AI/ (wiki, source summaries, skills).
  const [scope, setScope] = useState<"all" | "mine" | "ai">(() => {
    try {
      return (localStorage.getItem("vault-graph-scope") as "all" | "mine" | "ai") || "mine"
    } catch {
      return "mine"
    }
  })
  const pickScope = (v: "all" | "mine" | "ai") => {
    setScope(v)
    try {
      localStorage.setItem("vault-graph-scope", v)
    } catch {
      /* storage may be unavailable */
    }
  }
  const [hover, setHover] = useState<Node | null>(null)
  const [selected, setSelected] = useState<Node | null>(null)
  const [query, setQuery] = useState("")
  const [zoom, setZoom] = useState(1)
  const [health, setHealth] = useState<VaultStats["health"] | null>(null)
  const issues = health ? health.orphans + health.broken_links + health.missing_frontmatter : 0
  const fg = useRef<ForceGraphMethods<Node, Link> | undefined>(undefined)
  const fitted = useRef(false)
  const palette = usePalette()
  const box = useSize<HTMLDivElement>()

  useEffect(() => {
    api.stats().then((s) => setHealth(s.health), () => setHealth(null))
    api.graph().then((d) => {
      setData(d)
      setError(null)
    }, (e: Error) => setError(e.message))
  }, [refreshKey])

  // Folder colours: the three largest folders take slots 1–3 (fixed order), the rest fold into 其他.
  const folderColor = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of data?.nodes ?? []) if (!n.ghost && !n.system) counts.set(n.folder, (counts.get(n.folder) ?? 0) + 1)
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f]) => f)
    return { top: ranked.slice(0, 3), hasOther: ranked.length > 3 }
  }, [data])

  const colorOf = useCallback(
    (n: GraphNode) => {
      const i = folderColor.top.indexOf(n.folder)
      return i >= 0 ? palette.series[i] : palette.other
    },
    [folderColor, palette],
  )

  // Visible graph + adjacency, rebuilt only when data or filters change.
  const graph = useMemo(() => {
    if (!data) return { nodes: [] as Node[], links: [] as Link[], neighbors: new Map<string, Set<string>>() }
    const inScope = (n: GraphNode) => scope === "all" || (scope === "ai") === n.id.startsWith("AI/")
    const keep = new Set(
      data.nodes.filter((n) => !n.ghost && (showSystem || !n.system) && inScope(n)).map((n) => n.id),
    )
    // A not-yet-created note shows up only when something in view links to it.
    if (showGhosts) {
      const ghosts = new Set(data.nodes.filter((n) => n.ghost && (showSystem || !n.system)).map((n) => n.id))
      for (const l of data.links) {
        if (ghosts.has(l.target) && keep.has(l.source)) keep.add(l.target)
        if (ghosts.has(l.source) && keep.has(l.target)) keep.add(l.source)
      }
    }
    const links = data.links.filter((l) => keep.has(l.source) && keep.has(l.target))
    const neighbors = new Map<string, Set<string>>()
    for (const l of links) {
      if (!neighbors.has(l.source)) neighbors.set(l.source, new Set())
      if (!neighbors.has(l.target)) neighbors.set(l.target, new Set())
      neighbors.get(l.source)!.add(l.target)
      neighbors.get(l.target)!.add(l.source)
    }
    const nodes = data.nodes
      .filter((n) => keep.has(n.id))
      .map((n) => ({ ...n, degree: neighbors.get(n.id)?.size ?? 0 })) as Node[]
    return { nodes, links: links.map((l) => ({ ...l })) as Link[], neighbors }
  }, [data, showSystem, showGhosts, scope])

  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes])
  const focus = hover ?? selected
  const lit = useMemo(() => {
    if (!focus) return null
    return new Set([focus.id, ...(graph.neighbors.get(focus.id) ?? [])])
  }, [focus, graph.neighbors])

  // Spread the layout out and keep nodes from overlapping. Runs once the canvas exists
  // (the graph only mounts after the container has been measured).
  const ready = box.width > 0
  useEffect(() => {
    const f = fg.current
    if (!f) return
    const charge = f.d3Force("charge") as unknown as { strength: (s: number) => { distanceMax: (d: number) => void } }
    charge?.strength(-150).distanceMax(420)
    const link = f.d3Force("link") as unknown as { distance: (d: number) => void } | undefined
    link?.distance(58)
    f.d3Force("collide", forceCollide<Node>((n) => radius(n) + 9) as never)
    fitted.current = false
    f.d3ReheatSimulation()
  }, [graph, ready])

  // Label only the hubs at rest (top ~20% by links); everything appears once zoomed in.
  const hubCut = useMemo(() => {
    const degrees = graph.nodes.map((n) => n.degree).sort((a, b) => b - a)
    return degrees[Math.max(0, Math.min(degrees.length - 1, Math.ceil(degrees.length * 0.2) - 1))] ?? 0
  }, [graph.nodes])

  const focusNode = useCallback((n: Node) => {
    setSelected(n)
    if (n.x !== undefined && n.y !== undefined) {
      fg.current?.centerAt(n.x, n.y, 500)
      fg.current?.zoom(Math.max(zoom, 2.2), 500)
    }
  }, [zoom])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return graph.nodes.filter((n) => n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)).slice(0, 8)
  }, [query, graph.nodes])

  const radius = (n: Node) => 3 + Math.sqrt(n.degree) * 1.7

  const drawNode = useCallback(
    (node: Node, ctx: CanvasRenderingContext2D, scale: number) => {
      const r = radius(node)
      const dim = lit && !lit.has(node.id)
      const x = node.x ?? 0
      const y = node.y ?? 0
      ctx.globalAlpha = dim ? 0.18 : 1

      // 2px surface ring keeps overlapping marks distinct
      ctx.beginPath()
      ctx.arc(x, y, r + 1.5 / scale, 0, 2 * Math.PI)
      ctx.fillStyle = palette.canvas
      ctx.fill()

      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      if (node.ghost) {
        ctx.lineWidth = 1.4 / scale
        ctx.setLineDash([2 / scale, 2 / scale])
        ctx.strokeStyle = palette.other
        ctx.stroke()
        ctx.setLineDash([])
      } else {
        ctx.fillStyle = colorOf(node)
        ctx.fill()
      }
      if (selected?.id === node.id) {
        ctx.beginPath()
        ctx.arc(x, y, r + 3.5 / scale, 0, 2 * Math.PI)
        ctx.lineWidth = 1.5 / scale
        ctx.strokeStyle = palette.ink
        ctx.stroke()
      }

      // Labels: always for the focused neighbourhood, otherwise once zoomed in or for hubs.
      const showLabel = (lit ? lit.has(node.id) : scale > 1.8 || (node.degree >= hubCut && node.degree > 1)) || selected?.id === node.id
      if (showLabel) {
        const size = 12 / scale
        ctx.font = `${focus?.id === node.id ? 600 : 450} ${size}px ${palette.font}`
        ctx.textAlign = "center"
        ctx.textBaseline = "top"
        ctx.lineWidth = 3 / scale
        ctx.strokeStyle = palette.canvas
        ctx.strokeText(node.title, x, y + r + 3 / scale)
        ctx.fillStyle = node.ghost ? palette.other : focus?.id === node.id ? palette.ink : palette.muted
        ctx.fillText(node.title, x, y + r + 3 / scale)
      }
      ctx.globalAlpha = 1
    },
    [lit, palette, colorOf, selected, focus, hubCut],
  )

  const outgoing = selected ? graph.links.filter((l) => linkEnd(l.source) === selected.id).map((l) => byId.get(linkEnd(l.target))!).filter(Boolean) : []
  const incoming = selected ? graph.links.filter((l) => linkEnd(l.target) === selected.id).map((l) => byId.get(linkEnd(l.source))!).filter(Boolean) : []
  const realCount = graph.nodes.filter((n) => !n.ghost).length
  const ghostCount = graph.nodes.length - realCount

  return (
    <div className="relative flex h-full min-h-0">
      <div ref={box.ref} className="relative min-w-0 flex-1 overflow-hidden">
        {error ? (
          <p className="m-6 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13.5px] text-negative">無法讀取關聯圖：{error}</p>
        ) : data && graph.nodes.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <GraphIcon className="size-7 text-ink-faint" />
            <p className="mt-3 text-[14px] font-medium">還沒有可以顯示的筆記</p>
            <p className="mt-1 max-w-[40ch] text-[13px] text-ink-muted">新增筆記並用 [[筆記名稱]] 互相連結，關聯圖就會出現在這裡。</p>
          </div>
        ) : (
          box.width > 0 && (
            <ForceGraph2D<Node, Link>
              ref={fg}
              width={box.width}
              height={box.height}
              graphData={graph}
              backgroundColor="rgba(0,0,0,0)"
              nodeId="id"
              nodeLabel={() => ""}
              nodeCanvasObject={drawNode}
              nodePointerAreaPaint={(node, color, ctx) => {
                ctx.fillStyle = color
                ctx.beginPath()
                ctx.arc(node.x ?? 0, node.y ?? 0, radius(node) + 4, 0, 2 * Math.PI) // hit target larger than the mark
                ctx.fill()
              }}
              linkColor={(l) => {
                const touches = focus && (linkEnd(l.source) === focus.id || linkEnd(l.target) === focus.id)
                return touches ? palette.muted : palette.line
              }}
              linkWidth={(l) => (focus && (linkEnd(l.source) === focus.id || linkEnd(l.target) === focus.id) ? 1.6 : 0.8)}
              linkVisibility={(l) => !lit || (lit.has(linkEnd(l.source)) && lit.has(linkEnd(l.target)))}
              linkDirectionalArrowLength={(l) => (focus && linkEnd(l.source) === focus.id ? 3.5 : 0)}
              linkDirectionalArrowRelPos={0.92}
              warmupTicks={80}
              cooldownTicks={90}
              onEngineStop={() => {
                if (!fitted.current) {
                  fitted.current = true
                  fg.current?.zoomToFit(400, 70)
                  // A handful of notes would otherwise be blown up to fill the screen.
                  setTimeout(() => {
                    const k = fg.current?.zoom()
                    if (k && k > 2.6) fg.current?.zoom(2.6, 300)
                  }, 450)
                }
              }}
              onZoom={({ k }) => setZoom(k)}
              onNodeHover={(n) => setHover(n)}
              onNodeClick={(n) => focusNode(n)}
              onBackgroundClick={() => setSelected(null)}
            />
          )
        )}

        {/* Toolbar */}
        {data && graph.nodes.length > 0 && (
          <>
            {/* Top bar: search on the left, filters on the right; wraps instead of overlapping */}
            <div className="pointer-events-none absolute inset-x-4 top-4 flex flex-wrap items-start justify-between gap-2">
              <div className="pointer-events-auto relative w-full max-w-[320px] sm:w-[320px]">
                <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-ink-faint" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && matches[0] && !e.nativeEvent.isComposing) {
                      focusNode(matches[0])
                      setQuery("")
                    }
                    if (e.key === "Escape") setQuery("")
                  }}
                  placeholder="搜尋筆記"
                  aria-label="搜尋筆記"
                  className="h-9 w-full rounded-lg border border-line bg-surface/95 pr-3 pl-9 text-[13.5px] shadow-lift backdrop-blur outline-none placeholder:text-ink-faint focus:border-line-strong"
                />
                {matches.length > 0 && (
                  <ul className="rise-in absolute inset-x-0 top-11 z-10 rounded-lg border border-line bg-surface p-1 shadow-lift">
                    {matches.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => {
                            focusNode(n)
                            setQuery("")
                          }}
                          className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-subtle"
                        >
                          <span className="size-2 shrink-0 rounded-full" style={{ background: n.ghost ? "transparent" : colorOf(n), border: n.ghost ? `1px dashed ${palette.other}` : undefined }} />
                          <span className="min-w-0 truncate text-[13px]">{n.title}</span>
                          <span className="ml-auto shrink-0 truncate font-mono text-[11.5px] text-ink-faint">{n.ghost ? "未建立" : n.folder}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pointer-events-auto flex h-9 items-center gap-1 rounded-lg border border-line bg-surface/95 px-1 text-[12.5px] text-ink-muted shadow-lift backdrop-blur">
                <Button size="xs" asChild className="ml-0.5">
                  <a href={href({ view: "compose" })}>
                    <PlusIcon />
                    新增文件
                  </a>
                </Button>
                <Button variant="ghost" size="xs" asChild>
                  <a href={href({ view: "wiki" })}>
                    <BookOpenTextIcon />
                    Wiki
                  </a>
                </Button>
                <span className="h-4 w-px bg-line" />
                <div className="flex items-center" role="group" aria-label="顯示範圍">
                  {([["all", "全部"], ["mine", "我的"], ["ai", "AI"]] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => pickScope(v)}
                      aria-pressed={scope === v}
                      className={cn("h-7 rounded-sm px-2 transition-colors", scope === v ? "bg-subtle text-ink" : "hover:text-ink")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="h-4 w-px bg-line" />
                {/* Vault summary in one line; it only asks for attention when something needs fixing. */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="flex h-7 items-center gap-1.5 rounded-sm px-2 hover:bg-subtle hover:text-ink">
                      <span className="tabular-nums">{realCount} 篇筆記</span>
                      <span className="text-ink-faint">·</span>
                      {issues > 0 ? <span className="text-caution">{issues} 個問題</span> : <span>一切正常</span>}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <div className="space-y-1 px-2 py-1.5 text-[12.5px] text-ink-muted">
                      <div className="flex justify-between"><span>孤立筆記</span><span className="tabular-nums">{health?.orphans ?? "–"}</span></div>
                      <div className="flex justify-between"><span>斷掉的連結</span><span className="tabular-nums">{health?.broken_links ?? "–"}</span></div>
                      <div className="flex justify-between"><span>缺少 frontmatter</span><span className="tabular-nums">{health?.missing_frontmatter ?? "–"}</span></div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => onAsk(FIX_PROMPT)}>
                      <FirstAidKitIcon />
                      {issues > 0 ? "請 AI 修復" : "請 AI 再檢查一次"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <span className="h-4 w-px bg-line" />
                <Button variant="ghost" size="xs" asChild>
                  <a href={href({ view: "studio" })}>
                    <MicrophoneStageIcon />
                    NotebookLM
                  </a>
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-xs" aria-label="顯示選項">
                      <DotsThreeIcon weight="bold" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuCheckboxItem checked={showGhosts} onCheckedChange={(v) => setShowGhosts(Boolean(v))}>
                      顯示未建立的筆記
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={showSystem} onCheckedChange={(v) => setShowSystem(Boolean(v))}>
                      顯示系統檔
                    </DropdownMenuCheckboxItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Legend — identity is never colour-alone: folder names sit beside every swatch */}
            <div className="absolute bottom-4 left-4 flex max-w-[calc(100%-5rem)] flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-line bg-surface/95 px-3 py-2 text-[12.5px] text-ink-muted shadow-lift backdrop-blur">
              {folderColor.top.map((f, i) => (
                <span key={f} className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full" style={{ background: palette.series[i] }} />
                  {f}
                </span>
              ))}
              {folderColor.hasOther && (
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full" style={{ background: palette.other }} />
                  {OTHER}
                </span>
              )}
              {showGhosts && ghostCount > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full border border-dashed" style={{ borderColor: palette.other }} />
                  未建立
                </span>
              )}
              <span className="text-ink-faint tabular-nums">
                {realCount} 篇 · {graph.links.length} 條連結
              </span>
            </div>

            <div className="absolute right-4 bottom-4 flex flex-col overflow-hidden rounded-lg border border-line bg-surface/95 shadow-lift backdrop-blur">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="rounded-none" aria-label="放大" onClick={() => fg.current?.zoom(zoom * 1.4, 250)}>
                    <PlusIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left">放大</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="rounded-none border-y border-line" aria-label="縮小" onClick={() => fg.current?.zoom(zoom / 1.4, 250)}>
                    <MinusIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left">縮小</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="rounded-none" aria-label="顯示全部" onClick={() => fg.current?.zoomToFit(400, 70)}>
                    <ArrowsInIcon />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="left">顯示全部</TooltipContent>
              </Tooltip>
            </div>
          </>
        )}

        {!data && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-[13px] text-ink-faint">正在整理關聯…</div>
        )}
      </div>

      {/* Detail panel */}
      {selected && (
        <aside className="rise-in absolute inset-x-0 bottom-0 z-20 max-h-[60%] overflow-y-auto rounded-t-xl border-t border-line bg-surface p-5 shadow-lift md:static md:max-h-none md:w-[300px] md:shrink-0 md:rounded-none md:border-t-0 md:border-l md:shadow-none">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 className={cn("text-[16px] font-semibold tracking-[-0.01em] break-words", selected.ghost && "text-ink-muted italic")}>{selected.title}</h2>
              <p className="mt-1 truncate font-mono text-[12px] text-ink-faint">{selected.ghost ? "還沒有這篇筆記" : selected.id}</p>
            </div>
            <Button variant="ghost" size="icon-xs" onClick={() => setSelected(null)} aria-label="關閉">
              <XIcon />
            </Button>
          </div>

          {!selected.ghost && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-sm bg-subtle px-2 py-0.5 text-[12px] text-ink">
                <span className="size-2 rounded-full" style={{ background: colorOf(selected) }} />
                {selected.folder}
              </span>
              {selected.tags.map((t) => (
                <span key={t} className="rounded-sm bg-subtle px-2 py-0.5 text-[12px] text-ink-muted">#{t}</span>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {selected.ghost ? (
              <Button onClick={() => onAsk(`建立一篇名為「${selected.title}」的筆記：先讀取所有連到它的筆記（${incoming.map((n) => n.title).join("、")}），根據上下文判斷內容與適合的資料夾，用 create_note 建立並補上 frontmatter 與相關連結。`)}>
                <SparkleIcon />
                請 AI 建立這篇筆記
              </Button>
            ) : (
              <>
                <Button asChild>
                  <a href={obsidianUrl(vaultName, selected.id)}>
                    <ArrowSquareOutIcon />
                    在 Obsidian 開啟
                  </a>
                </Button>
                <div className="-mx-2 mt-1 flex flex-col">
                  <Button variant="ghost" size="sm" className="justify-start" onClick={() => onAsk(`幫「${selected.title}」這篇筆記搜尋相關的筆記，在文末加入「## 相關」段落列出 [[連結]]，並在對方筆記也加上反向連結。`)}>
                    <LinkSimpleIcon />
                    找相關連結
                  </Button>
                  <Button variant="ghost" size="sm" className="justify-start" asChild>
                    <a href={href({ view: "studio", note: selected.id })}>
                      <MicrophoneStageIcon />
                      做成 Podcast 或學習指南
                    </a>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-start"
                    onClick={() =>
                      onAsk(
                        `把筆記「${selected.id}」發布成 Google 文件：讀取內容，轉成乾淨的 HTML（保留標題、清單、表格、粗體；[[連結]] 轉成純文字），用 Google Drive 建立 Google 文件（標題用筆記名稱）。完成後在這篇筆記的 frontmatter 加上 gdoc: 文件連結，並把連結回覆給我。`,
                        { google: true },
                      )
                    }
                  >
                    <GoogleLogoIcon />
                    發布成 Google 文件
                  </Button>
                </div>
              </>
            )}
          </div>

          <div className="mt-6 space-y-5">
            <NoteList title="連到" items={outgoing} onPick={focusNode} />
            <NoteList title="被連到" items={incoming} onPick={focusNode} />
          </div>
        </aside>
      )}
    </div>
  )
}
