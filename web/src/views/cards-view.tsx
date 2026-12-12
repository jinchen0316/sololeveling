import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { forceCollide } from "d3-force-3d"
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from "react-force-graph-2d"
import { ArrowSquareOutIcon, CardsIcon, PencilSimpleIcon, WarningIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import { api, obsidianUrl, type Card, type CardBox } from "@/lib/api"
import { renderMarkdown } from "@/lib/markdown"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"

type N = NodeObject<{ id: string; title: string; degree: number; orphan: boolean }>
type E = LinkObject<N>

/** 卡片盒: the user's permanent notes as a network. Click a card to read it and follow its links. */
export function CardsView({ vaultName }: { vaultName: string }) {
  const [d, setD] = useState<CardBox | null>(null)
  const [trail, setTrail] = useState<string[]>([])
  const [card, setCard] = useState<Card | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const fg = useRef<ForceGraphMethods<N, E> | undefined>(undefined)
  const [size, setSize] = useState({ w: 0, h: 0 })

  const load = useCallback(() => api.cards().then(setD, (e: Error) => toast.error("無法讀取卡片盒", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (!d || !box.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [d])

  const current = trail[trail.length - 1]
  useEffect(() => {
    if (!current) return setCard(null)
    api.card(current).then(setCard, (e: Error) => toast.error(e.message))
  }, [current])

  const graph = useMemo(() => {
    const cs = d?.cards ?? []
    const stems = new Set(cs.map((c) => c.stem))
    const links: E[] = cs.flatMap((c) => c.card_links.filter((l) => stems.has(l)).map((l) => ({ source: c.stem, target: l }) as E))
    const nodes: N[] = cs.map((c) => ({ id: c.stem, title: c.title, degree: c.card_links.length + c.backlinks.length, orphan: !c.card_links.length && !c.backlinks.length }))
    return { nodes, links }
  }, [d])

  useEffect(() => {
    const g = fg.current
    if (!g) return
    g.d3Force("charge")?.strength(-180)
    g.d3Force("collide", forceCollide(22) as never)
  }, [graph, size.w])

  const open = (stem: string) => setTrail((t) => (t[t.length - 1] === stem ? t : [...t, stem]))

  const draw = useCallback(
    (n: N, ctx: CanvasRenderingContext2D, scale: number) => {
      const r = 4 + Math.min(6, n.degree * 1.2)
      const on = n.id === current
      ctx.beginPath()
      ctx.arc(n.x ?? 0, n.y ?? 0, r, 0, Math.PI * 2)
      ctx.fillStyle = n.orphan ? "rgba(255,170,90,0.25)" : on ? "#ffd278" : "rgba(255,210,120,0.75)"
      ctx.fill()
      ctx.lineWidth = on ? 2.2 : 1
      ctx.strokeStyle = n.orphan ? "#ffaa5a" : "#ffd278"
      ctx.stroke()
      if (scale > 0.6 || on) {
        ctx.font = `${Math.max(3.5, 11.5 / Math.max(scale, 1))}px "Geist Variable", "Microsoft JhengHei", sans-serif`
        ctx.fillStyle = "rgba(219,232,255,0.9)"
        ctx.textAlign = "center"
        ctx.textBaseline = "top"
        const t = n.title.length > 18 ? `${n.title.slice(0, 18)}…` : n.title
        ctx.fillText(t, n.x ?? 0, (n.y ?? 0) + r + 2)
      }
    },
    [current],
  )

  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  if (!d.cards.length)
    return (
      <div className="mx-auto max-w-[720px] px-6 py-16 text-center">
        <CardsIcon className="mx-auto size-10 text-[rgb(255_210_120)]" />
        <p className="sys-glow-text mt-4 text-[20px] font-semibold">卡片盒還是空的</p>
        <p className="mt-2 text-[14px] leading-relaxed text-[rgb(219_232_255/0.7)]">
          卡片盒裡的每張卡只寫一個想法，用一句話寫成主張，再連到其他卡片。卡片之間的連結越多，越能長出新想法。
        </p>
        <a href={href({ view: "writing" })} className="hud-slot mt-6 inline-flex items-center gap-2 px-4 py-2 text-[14px]">
          <PencilSimpleIcon className="size-4" />到工作檯寫第一張卡
        </a>
      </div>
    )

  const body = card?.body?.replace(/^#\s.+\n+/, "").split(/\n## 連結\n/)[0] ?? ""
  const cardsByStem = Object.fromEntries(d.cards.map((c) => [c.stem, c]))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1400px] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[1fr_420px]">
        <Win code="ZETTELKASTEN" title={`卡片盒 · ${d.cards.length} 張`} className="flex flex-col">
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[rgb(219_232_255/0.55)]">
            <span>點越大＝連結越多</span>
            <span className="text-[rgb(255_170_90)]">空心橘點＝孤立卡片（還沒連到任何卡）</span>
            <span className="ml-auto">點一張卡開始讀</span>
          </div>
          <div ref={box} className="hud-map relative h-[560px] overflow-hidden border border-[rgb(94_203_255/0.15)]">
            {size.w > 0 && (
              <ForceGraph2D<N, E>
                ref={fg}
                width={size.w}
                height={size.h}
                graphData={graph}
                nodeCanvasObject={draw}
                nodePointerAreaPaint={(n, col, ctx) => {
                  ctx.fillStyle = col
                  ctx.beginPath()
                  ctx.arc(n.x ?? 0, n.y ?? 0, 10, 0, Math.PI * 2)
                  ctx.fill()
                }}
                linkColor={() => "rgba(255,210,120,0.3)"}
                linkDirectionalArrowLength={3}
                linkDirectionalArrowRelPos={0.92}
                onNodeClick={(n) => open(String(n.id))}
                cooldownTicks={120}
                onEngineStop={() => fg.current?.zoomToFit(400, 40)}
                backgroundColor="rgba(0,0,0,0)"
              />
            )}
          </div>
        </Win>

        <div className="space-y-4">
          {card ? (
            <Win code="CARD" title={card.id || "卡片"}>
              {trail.length > 1 && (
                <nav className="mb-3 flex flex-wrap items-center gap-1 text-[11.5px] text-[rgb(219_232_255/0.5)]">
                  {trail.map((s, i) => (
                    <span key={`${s}-${i}`} className="flex items-center gap-1">
                      {i > 0 && <span>›</span>}
                      <button type="button" onClick={() => setTrail(trail.slice(0, i + 1))} className={cn("max-w-[10em] truncate hover:text-white", i === trail.length - 1 && "text-[rgb(255_210_120)]")}>
                        {cardsByStem[s]?.title ?? s}
                      </button>
                    </span>
                  ))}
                </nav>
              )}
              <p className="sys-glow-text text-[18px] leading-snug font-semibold">{card.title}</p>
              <div className="prose-agent mt-3 text-[14.5px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(body) }} />
              {card.source && <p className="mt-2 text-[12px] text-[rgb(219_232_255/0.55)]">出處：{card.source}</p>}
              <div className="mt-4 space-y-3 border-t border-[rgb(94_203_255/0.2)] pt-3">
                <div>
                  <p className="sys-label mb-1">links →</p>
                  <div className="flex flex-wrap gap-1">
                    {card.links.map((l) =>
                      cardsByStem[l] ? (
                        <button key={l} type="button" onClick={() => open(l)} className="sys-badge !border-[rgb(255_210_120/0.6)] px-2 py-0.5 text-[12px]">{cardsByStem[l].title}</button>
                      ) : (
                        <span key={l} className="sys-badge px-2 py-0.5 text-[12px]" title="知識庫裡的其他筆記">{l}</span>
                      ),
                    )}
                    {!card.links.length && <span className="text-[12px] text-[rgb(219_232_255/0.45)]">沒有連結</span>}
                  </div>
                </div>
                <div>
                  <p className="sys-label mb-1">← linked from</p>
                  <div className="flex flex-wrap gap-1">
                    {card.backlinks.map((l) => (
                      <button key={l} type="button" onClick={() => open(l)} className="sys-badge !border-[rgb(255_210_120/0.6)] px-2 py-0.5 text-[12px]">{cardsByStem[l]?.title ?? l}</button>
                    ))}
                    {!card.backlinks.length && <span className="text-[12px] text-[rgb(219_232_255/0.45)]">還沒有卡片連到這張</span>}
                  </div>
                </div>
              </div>
              <div className="mt-4 flex gap-2">
                <a href={href({ view: "writing" })} className="hud-slot flex items-center gap-2 px-3 py-1.5 text-[13px]" title="到工作檯（卡片模式）編輯或寫一張回應卡">
                  <PencilSimpleIcon className="size-4" />到工作檯
                </a>
                <a href={obsidianUrl(vaultName, card.path)} className="hud-icon" title="在 Obsidian 開啟"><ArrowSquareOutIcon className="size-4" /></a>
              </div>
            </Win>
          ) : (
            <Win code="CARDS" title="最近的卡片">
              <ul className="max-h-[460px] space-y-1 overflow-y-auto">
                {d.cards.slice(0, 40).map((c) => (
                  <li key={c.stem}>
                    <button type="button" onClick={() => open(c.stem)} className="hud-slot block w-full px-2.5 py-2 text-left">
                      <span className="block truncate text-[13.5px]">{c.title}</span>
                      <span className="block text-[11px] text-[rgb(219_232_255/0.5)]">{c.id} · 連出 {c.card_links.length} · 被連 {c.backlinks.length}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Win>
          )}

          {d.orphans.length > 0 && (
            <Win code="ORPHANS" title={`孤立卡片（${d.orphans.length}）`}>
              <p className="mb-2 flex items-center gap-1.5 text-[12px] text-[rgb(255_170_90)]"><WarningIcon className="size-3.5" />沒有連到其他卡片，也沒被連到。找機會把它們接進網路。</p>
              <div className="flex flex-wrap gap-1">
                {d.orphans.slice(0, 20).map((s) => (
                  <button key={s} type="button" onClick={() => open(s)} className="sys-badge px-2 py-0.5 text-[12px]">{cardsByStem[s]?.title ?? s}</button>
                ))}
              </div>
            </Win>
          )}
        </div>
      </div>
    </div>
  )
}
