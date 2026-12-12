import { useLayoutEffect, useRef, type ReactNode } from "react"
import type { Chess, Square } from "chess.js"
import { cn } from "@/lib/utils"

const FILES = "abcdefgh"
const GLYPH: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }

export function Piece({ type, color }: { type: string; color: "w" | "b" }) {
  return <span className={cn("chess-piece", color === "w" ? "white" : "black")}>{GLYPH[type]}{"︎"}</span>
}

/** A move to animate: the piece slides from `from` to `to` (plus the rook when castling). */
export type Slide = { from: string; to: string; flags?: string; key: number }
export type Arrow = { from: string; to: string; tone: "best" | "played" | "threat" }

function rookSlide(s: Slide): { from: string; to: string } | null {
  if (!s.flags) return null
  const rank = s.to[1]
  if (s.flags.includes("k")) return { from: `h${rank}`, to: `f${rank}` }
  if (s.flags.includes("q")) return { from: `a${rank}`, to: `d${rank}` }
  return null
}

/** Starts at the origin square's offset and glides to its own square. */
function Glide({ dx, dy, children }: { dx: number; dy: number; children: ReactNode }) {
  const el = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const e = el.current
    if (!e) return
    e.style.transition = "none"
    e.style.transform = `translate(${dx}px, ${dy}px)`
    void e.offsetWidth // commit the start position before animating
    requestAnimationFrame(() => {
      e.style.transition = "transform 230ms cubic-bezier(0.2, 0.8, 0.2, 1)"
      e.style.transform = "translate(0, 0)"
    })
  }, [dx, dy])
  return <span ref={el} className="relative z-20 grid size-full place-items-center">{children}</span>
}

export function ChessBoard({ chess, orientation, size, slide, arrows = [], sel, targets, last, hint, interactive, onSquare, onDrop, children }: {
  chess: Chess
  orientation: "w" | "b"
  size: number
  slide?: Slide | null
  arrows?: Arrow[]
  sel?: string | null
  targets?: Set<string>
  last?: { from: string; to: string } | null
  hint?: [string, string] | null
  interactive?: boolean
  onSquare?: (sq: Square) => void
  onDrop?: (from: Square, to: Square) => void
  children?: ReactNode
}) {
  const rows = chess.board()
  const order = orientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0]
  const sq = size / 8
  // display coordinates (column, row from the top) of a square
  const at = (s: string) => {
    const f = FILES.indexOf(s[0])
    const r = 8 - Number(s[1])
    return orientation === "w" ? [f, r] : [7 - f, 7 - r]
  }
  const offset = (from: string, to: string) => {
    const [fx, fy] = at(from)
    const [tx, ty] = at(to)
    return { dx: (fx - tx) * sq, dy: (fy - ty) * sq }
  }
  const rook = slide ? rookSlide(slide) : null
  const king = chess.inCheck() ? rows.flat().find((p) => p && p.type === "k" && p.color === chess.turn())?.square : undefined

  return (
    <div className="chess-board relative select-none" style={{ width: size, height: size }}>
      {order.map((r) =>
        order.map((f) => {
          const name = `${FILES[f]}${8 - r}` as Square
          const p = rows[r][f]
          const light = (r + f) % 2 === 0
          const glide = slide && name === slide.to ? offset(slide.from, slide.to) : rook && name === rook.to ? offset(rook.from, rook.to) : null
          const piece = p && <Piece type={p.type} color={p.color} />
          return (
            <button
              key={name}
              type="button"
              onClick={() => interactive && onSquare?.(name)}
              onDragOver={(e) => interactive && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                const from = e.dataTransfer.getData("text/plain") as Square
                if (from && interactive) onDrop?.(from, name)
              }}
              className={cn(
                "chess-sq",
                light ? "light" : "dark",
                sel === name && "sel",
                last && (last.from === name || last.to === name) && "last",
                hint && hint.includes(name) && "hint",
                king === name && "check",
              )}
              aria-label={name}
            >
              {f === order[0] && <span className="coord rank">{8 - r}</span>}
              {r === order[7] && <span className="coord file">{FILES[f]}</span>}
              {p && (
                <span
                  draggable={Boolean(interactive && p.color === orientation)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", name)
                    onSquare?.(name)
                  }}
                  className="grid size-full place-items-center"
                >
                  {glide ? <Glide key={`${slide!.key}-${name}`} dx={glide.dx} dy={glide.dy}>{piece}</Glide> : piece}
                </span>
              )}
              {targets?.has(name) && <i className={p ? "cap" : "dot"} />}
            </button>
          )
        }),
      )}
      {arrows.length > 0 && (
        <svg className="pointer-events-none absolute inset-0 z-30" viewBox="0 0 8 8" aria-hidden>
          <defs>
            {(["best", "played", "threat"] as const).map((t) => (
              <marker key={t} id={`arrow-${t}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" className={`chess-arrow-head ${t}`} />
              </marker>
            ))}
          </defs>
          {arrows.map((a, i) => {
            const [fx, fy] = at(a.from)
            const [tx, ty] = at(a.to)
            const len = Math.hypot(tx - fx, ty - fy) || 1
            const ex = tx + 0.5 - ((tx - fx) / len) * 0.28 // stop short so the head sits inside the square
            const ey = ty + 0.5 - ((ty - fy) / len) * 0.28
            return <line key={i} x1={fx + 0.5} y1={fy + 0.5} x2={ex} y2={ey} className={`chess-arrow ${a.tone}`} markerEnd={`url(#arrow-${a.tone})`} />
          })}
        </svg>
      )}
      {children}
    </div>
  )
}
