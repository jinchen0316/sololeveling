// Judging moves with the engine, the way Lichess does: compare the winning chances before and after a move.
// A drop of 30+ points is a 失誤 (blunder ??), 20+ a 錯著 (mistake ?), 10+ 不精確 (inaccuracy ?!).

import { Chess } from "chess.js"
import type { Engine } from "@/lib/engine"

export type Eval = { white: number; best: string; pv: string[] } // white's view, centipawns
export type MarkKind = "blunder" | "mistake" | "inaccuracy"
export type Mark = {
  ply: number // index of the move in the game (0 = white's first move)
  kind: MarkKind | null
  san: string
  bestSan: string
  bestUci: string
  playedUci: string
  line: string[] // the engine's main line from before the move, in SAN
  reply: string // the opponent's best answer after the move, in SAN
  replyUci: string
  drop: number // winning-chance points lost
  before: number // player's winning chance before (0–100)
  after: number
}

export const KIND_LABEL: Record<MarkKind, string> = { blunder: "失誤", mistake: "錯著", inaccuracy: "不精確" }
export const KIND_SYMBOL: Record<MarkKind, string> = { blunder: "??", mistake: "?", inaccuracy: "?!" }

/** Winning chance (0–100) for the side whose centipawn score this is. */
export function winPct(cp: number): number {
  const c = Math.max(-1000, Math.min(1000, cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1)
}

/** Position after every move: fens[0] is the start, fens[i + 1] follows move i. */
export function replay(sans: string[]): { fens: string[]; uci: string[]; flags: string[] } {
  const c = new Chess()
  const fens = [c.fen()]
  const uci: string[] = []
  const flags: string[] = []
  for (const s of sans) {
    const m = c.move(s)
    uci.push(m.from + m.to + (m.promotion ?? ""))
    flags.push(m.flags)
    fens.push(c.fen())
  }
  return { fens, uci, flags }
}

function sanLine(fen: string, ucis: string[], max = 5): string[] {
  const c = new Chess(fen)
  const out: string[] = []
  for (const u of ucis.slice(0, max)) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined }).san)
    } catch {
      break
    }
  }
  return out
}

/** Evaluate one position (game-over positions are scored without the engine). */
export async function evaluate(engine: Engine, fen: string): Promise<Eval> {
  const c = new Chess(fen)
  const stm = c.turn()
  if (c.isCheckmate()) return { white: stm === "w" ? -10000 : 10000, best: "", pv: [] }
  if (c.isDraw() || c.isStalemate()) return { white: 0, best: "", pv: [] }
  const r = await engine.analyze(fen)
  return { white: stm === "w" ? r.cp : -r.cp, best: r.best, pv: r.pv }
}

/** Judge move `ply` (played from fens[ply]) for the side that played it. */
export function judge(ply: number, fens: string[], sans: string[], uci: string[], evals: (Eval | undefined)[]): Mark | null {
  const a = evals[ply]
  const b = evals[ply + 1]
  if (!a || !b) return null
  const side = new Chess(fens[ply]).turn()
  const sign = side === "w" ? 1 : -1
  const before = winPct(sign * a.white)
  const after = winPct(sign * b.white)
  const drop = Math.max(0, before - after)
  const playedBest = a.best === uci[ply]
  const kind: MarkKind | null = playedBest ? null : drop >= 30 ? "blunder" : drop >= 20 ? "mistake" : drop >= 10 ? "inaccuracy" : null
  const line = sanLine(fens[ply], a.pv.length ? a.pv : a.best ? [a.best] : [])
  const reply = sanLine(fens[ply + 1], b.best ? [b.best] : [], 1)[0] ?? ""
  return { ply, kind, san: sans[ply], bestSan: line[0] ?? "", bestUci: a.best, playedUci: uci[ply], line, reply, replyUci: b.best,
           drop: Math.round(drop), before: Math.round(before), after: Math.round(after) }
}

/** Accuracy (0–100) from the winning-chance drops, Lichess' formula. */
export function accuracy(marks: Mark[]): number {
  if (!marks.length) return 100
  const per = marks.map((m) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * m.drop) - 3.1669)))
  return Math.round(per.reduce((s, x) => s + x, 0) / per.length)
}
