import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Chess, type Square } from "chess.js"
import {
  ArrowCounterClockwiseIcon, CaretDoubleLeftIcon, CaretDoubleRightIcon, CaretLeftIcon, CaretRightIcon, FlagIcon,
  LightbulbIcon, MagnifyingGlassIcon, SwordIcon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { ChessBoard, Piece, type Arrow, type Slide } from "@/components/chess-board"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Gold, Monster, Rank, Win } from "@/components/world-ui"
import { api, type ChessData, type ChessOpponent, type ChessResult } from "@/lib/api"
import { accuracy, evaluate, judge, KIND_LABEL, KIND_SYMBOL, replay, winPct, type Eval, type Mark } from "@/lib/chess-coach"
import { Engine } from "@/lib/engine"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

const SAVE_KEY = "vault-agent-chess"
const COACH_KEY = "vault-agent-chess-coach"
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 }
const RESULT_LABEL: Record<ChessResult, string> = { win: "勝", draw: "和", loss: "負" }
const KIND_TONE = { blunder: "text-[#ff6b7a]", mistake: "text-[#ffa25a]", inaccuracy: "text-[#ffd278]" } as const

type Saved = { rank: string; color: "w" | "b"; pgn: string }
type Over = { result: ChessResult; reason: string; xp?: number; gold?: number }
type Review = {
  sans: string[]; color: "w" | "b"; title: string; gameId: string | null; idx: number
  evals: (Eval | undefined)[]; done: number; marks: Mark[] | null
}

function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? (JSON.parse(raw) as Saved) : null
  } catch {
    return null
  }
}
function store(s: Saved | null) {
  try {
    if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s))
    else localStorage.removeItem(SAVE_KEY)
  } catch {
    /* private window: the game just won't survive a reload */
  }
}
function coachPref(): boolean {
  try {
    return localStorage.getItem(COACH_KEY) !== "off"
  } catch {
    return true
  }
}

/** How the game ended, from the player's side; null while it's still going. */
function ending(c: Chess, me: "w" | "b"): Over | null {
  if (c.isCheckmate()) return c.turn() === me ? { result: "loss", reason: "被將死" } : { result: "win", reason: "將死" }
  if (c.isStalemate()) return { result: "draw", reason: "逼和" }
  if (c.isThreefoldRepetition()) return { result: "draw", reason: "三次重複" }
  if (c.isInsufficientMaterial()) return { result: "draw", reason: "子力不足" }
  if (c.isDrawByFiftyMoves()) return { result: "draw", reason: "五十步規則" }
  return null
}

/** Pieces of each side that are off the board, and the material balance. */
function material(c: Chess, me: "w" | "b") {
  const onBoard: Record<string, number> = {}
  for (const p of c.board().flat()) if (p) onBoard[p.color + p.type] = (onBoard[p.color + p.type] ?? 0) + 1
  const taken = (side: "w" | "b") => Object.keys(START).flatMap((t) => Array(Math.max(0, START[t] - (onBoard[side + t] ?? 0))).fill(t) as string[])
  const score = (side: "w" | "b") => taken(side === "w" ? "b" : "w").reduce((s, t) => s + VALUE[t], 0)
  const foe: "w" | "b" = me === "w" ? "b" : "w"
  return { mine: taken(me), theirs: taken(foe), diff: score(me) - score(foe), foe }
}

/** The board column: as large a square as fits the window. */
function useBoardSize(deps: unknown[]) {
  const area = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(480)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      const wide = window.innerWidth >= 1024 // side by side: the board column has the window's full height
      const height = wide ? r.height : window.innerHeight - r.top - (window.innerWidth < 768 ? 96 : 24) // room for the phone's bottom bar
      setSize(Math.max(240, Math.floor(Math.min(r.width, height - 64)))) // 64 = the rows above and below the board
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener("resize", measure)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", measure)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { area, size }
}

export function ChessView() {
  const [d, setD] = useState<ChessData | null>(null)
  const [opp, setOpp] = useState<ChessOpponent | null>(null)
  const [color, setColor] = useState<"w" | "b">("w")
  const [pick, setPick] = useState<{ rank: string; color: "w" | "b" | "random" }>({ rank: "E", color: "w" })
  const game = useRef(new Chess())
  const [, setTick] = useState(0)
  const redraw = () => setTick((t) => t + 1)
  const [sel, setSel] = useState<Square | null>(null)
  const [hint, setHint] = useState<[string, string] | null>(null)
  const [thinking, setThinking] = useState(false)
  const [over, setOver] = useState<Over | null>(null)
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null)
  const [slide, setSlide] = useState<Slide | null>(null)
  const [coach, setCoach] = useState(coachPref)
  const [marks, setMarks] = useState<Record<number, Mark>>({})
  const [review, setReview] = useState<Review | null>(null)
  const [lastId, setLastId] = useState<string | null>(null)
  // evaluations by position (FEN): each position is analyzed once, whichever game or review asks first
  const evalDone = useRef(new Map<string, Eval>())
  const evalWait = useRef(new Map<string, Promise<Eval>>())
  const engine = useRef<Engine | null>(null)
  const recorded = useRef(false)
  const reviewRun = useRef(0)
  const moveList = useRef<HTMLOListElement>(null)
  const { area, size } = useBoardSize([opp, d, review === null])

  const getEngine = () => (engine.current ??= new Engine())
  useEffect(() => () => engine.current?.stop(), [])

  const load = useCallback(() => api.chess().then(setD, (e: Error) => toast.error("無法讀取棋局資料", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])

  // Resume an unfinished game after a reload or a trip to another page.
  useEffect(() => {
    if (!d || opp) return
    const s = loadSaved()
    const o = s && d.opponents.find((x) => x.rank === s.rank)
    if (!s || !o) return
    try {
      game.current.loadPgn(s.pgn)
    } catch {
      store(null)
      return
    }
    setOpp(o)
    setColor(s.color)
    getEngine().newGame()
    redraw()
  }, [d, opp])

  const c = game.current
  const persist = () => opp && store({ rank: opp.rank, color, pgn: c.pgn() })
  const animate = (m: { from: string; to: string; flags: string }) => setSlide({ from: m.from, to: m.to, flags: m.flags, key: Date.now() })

  // ── live coach: evaluate positions and judge each of the player's moves ──
  const evalFen = useCallback((fen: string): Promise<Eval> => {
    const done = evalDone.current.get(fen)
    if (done) return Promise.resolve(done)
    let p = evalWait.current.get(fen)
    if (!p) {
      p = evaluate(getEngine(), fen).then((e) => {
        evalDone.current.set(fen, e)
        evalWait.current.delete(fen)
        return e
      })
      evalWait.current.set(fen, p)
    }
    return p
  }, [])
  const judgeLast = useCallback(async (ply: number, board: Chess) => {
    const sans = board.history().slice(0, ply + 1)
    const { fens, uci } = replay(sans)
    const [a, b] = await Promise.all([evalFen(fens[ply]), evalFen(fens[ply + 1])])
    if (board !== game.current || board.history()[ply] !== sans[ply]) return // a new game, or the move was taken back
    const ev: (Eval | undefined)[] = []
    ev[ply] = a
    ev[ply + 1] = b
    const m = judge(ply, fens, sans, uci, ev)
    if (m) setMarks((x) => ({ ...x, [ply]: m }))
  }, [evalFen])

  const finish = useCallback(
    async (o: Over) => {
      setOver(o)
      store(null)
      if (recorded.current || !opp) return
      recorded.current = true
      try {
        const r = await api.chessRecord({ rank: opp.rank, color, result: o.result, reason: o.reason, moves: c.history(), pgn: c.pgn() })
        setOver({ ...o, xp: r.xp, gold: r.gold })
        setLastId(r.game.id)
        setD(r.view)
        if (r.xp || r.gold) notify(`對戰${RESULT_LABEL[o.result]}：${opp.name}`, `智力 +${r.xp} EXP${r.gold ? ` · 金幣 +${r.gold}` : ""}`)
      } catch (e) {
        toast.error("棋局紀錄失敗", { description: (e as Error).message })
      }
    },
    [opp, color, c],
  )

  const engineMove = useCallback(async () => {
    if (!opp) return
    const board = game.current // a new game started meanwhile → drop this reply
    setThinking(true)
    const started = Date.now()
    let uci = ""
    const legal = c.moves({ verbose: true })
    if (Math.random() < opp.random) {
      const m = legal[Math.floor(Math.random() * legal.length)]
      uci = m.from + m.to + (m.promotion ?? "")
    } else {
      try {
        uci = await getEngine().best(c.fen(), opp)
      } catch {
        uci = ""
      }
    }
    await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - started))))
    if (board !== game.current) return setThinking(false)
    let m
    try {
      m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined })
    } catch {
      m = legal[0] ? c.move(legal[0]) : null
    }
    if (m) animate(m)
    setThinking(false)
    redraw()
    persist()
    const o = ending(c, color)
    if (o) finish(o)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opp, c, color, finish])

  // The engine moves whenever it's its turn (including the first move when the player takes black).
  useEffect(() => {
    if (opp && !over && !thinking && !promo && !review && c.turn() !== color && !c.isGameOver()) engineMove()
  })
  // While the player thinks, the coach already evaluates the position (so judging their move is quick).
  useEffect(() => {
    if (opp && coach && !over && !review && c.turn() === color && !c.isGameOver()) void evalFen(c.fen())
  })

  useEffect(() => {
    moveList.current?.scrollTo({ top: moveList.current.scrollHeight })
  })

  const start = (rematch = false) => {
    if (!d) return
    const o = d.opponents.find((x) => x.rank === (rematch && opp ? opp.rank : pick.rank))
    if (!o) return
    const side = rematch ? color : pick.color === "random" ? (Math.random() < 0.5 ? "w" : "b") : pick.color
    game.current = new Chess()
    recorded.current = false
    setMarks({})
    setLastId(null)
    setReview(null)
    setOver(null)
    setSel(null)
    setHint(null)
    setSlide(null)
    setColor(side)
    setOpp(o)
    getEngine().newGame()
    store({ rank: o.rank, color: side, pgn: "" })
  }

  const leave = () => {
    reviewRun.current++
    setOpp(null)
    setOver(null)
    setReview(null)
    game.current = new Chess()
    store(null)
    load()
  }

  const play = (from: Square, to: Square, promotion?: string, dragged = false) => {
    let m
    try {
      m = c.move({ from, to, promotion })
    } catch {
      return false
    }
    const ply = c.history().length - 1
    if (!dragged) animate(m)
    else setSlide(null)
    setSel(null)
    setHint(null)
    if (coach) void judgeLast(ply, c) // queued on the engine before its reply
    redraw()
    persist()
    const o = ending(c, color)
    if (o) finish(o)
    return true
  }

  const tryMove = (from: Square, to: Square, dragged = false) => {
    const m = c.moves({ square: from, verbose: true }).filter((x) => x.to === to)
    if (!m.length) return false
    if (m.some((x) => x.promotion)) {
      setPromo({ from, to })
      setSel(null)
      return true
    }
    return play(from, to, undefined, dragged)
  }

  const myTurn = Boolean(opp) && !over && !thinking && !review && c.turn() === color
  const targets = useMemo(
    () => new Set<string>(sel ? c.moves({ square: sel, verbose: true }).map((m) => m.to) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sel, c.fen()],
  )

  const clickSquare = (sq: Square) => {
    if (!myTurn) return
    const p = c.get(sq)
    if (sel && targets.has(sq)) return void tryMove(sel, sq)
    setSel(p && p.color === color ? (sel === sq ? null : sq) : null)
  }

  const undo = () => {
    if (!myTurn) return
    // Take back the engine's reply and the player's move.
    c.undo()
    if (c.turn() !== color) c.undo()
    const n = c.history().length
    setMarks((x) => Object.fromEntries(Object.entries(x).filter(([k]) => Number(k) < n)))
    setSel(null)
    setHint(null)
    setSlide(null)
    redraw()
    persist()
  }

  const resign = () => {
    if (!opp || over) return
    if (!confirm(`向「${opp.name}」認輸？`)) return
    finish({ result: "loss", reason: "認輸" })
  }

  const askHint = async () => {
    if (!myTurn) return
    const uci = await getEngine().best(c.fen(), { skill: 20, depth: 12, movetime: 700 })
    if (uci) setHint([uci.slice(0, 2), uci.slice(2, 4)])
  }

  const toggleCoach = () => {
    const v = !coach
    setCoach(v)
    try {
      localStorage.setItem(COACH_KEY, v ? "on" : "off")
    } catch {
      /* fine */
    }
  }

  // ── review: every position evaluated, every one of the player's moves judged ──
  const startReview = useCallback(async (sans: string[], side: "w" | "b", title: string, gameId: string | null) => {
    const run = ++reviewRun.current
    const { fens, uci } = replay(sans)
    const ev: (Eval | undefined)[] = fens.map((f) => evalDone.current.get(f)) // positions the live coach already analyzed
    setSlide(null)
    setReview({ sans, color: side, title, gameId, idx: sans.length, evals: ev, done: ev.filter(Boolean).length, marks: null })
    getEngine().newGame()
    for (let i = 0; i < fens.length; i++) {
      if (run !== reviewRun.current) return
      if (!ev[i]) ev[i] = await evalFen(fens[i])
      setReview((r) => (r ? { ...r, evals: ev, done: i + 1 } : r))
    }
    if (run !== reviewRun.current) return
    const ms: Mark[] = []
    for (let p = 0; p < sans.length; p++) {
      if ((p % 2 === 0 ? "w" : "b") !== side) continue
      const m = judge(p, fens, sans, uci, ev)
      if (m) ms.push(m)
    }
    setReview((r) => (r ? { ...r, marks: ms } : r))
    if (gameId) {
      const summary = { accuracy: accuracy(ms), blunders: ms.filter((m) => m.kind === "blunder").length,
                        mistakes: ms.filter((m) => m.kind === "mistake").length, inaccuracies: ms.filter((m) => m.kind === "inaccuracy").length }
      api.chessReview(gameId, summary).then(() => load(), () => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, evalFen])

  const reviewPast = async (id: string) => {
    try {
      const g = await api.chessGame(id)
      const o = d?.opponents.find((x) => x.rank === g.rank)
      setColor(g.color)
      setOpp(o ?? null)
      setOver(null)
      game.current = new Chess()
      for (const s of g.moves) game.current.move(s)
      startReview(g.moves, g.color, `${g.day} vs ${o?.name ?? g.rank} · ${RESULT_LABEL[g.result]}`, g.id)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const reviewThis = () => {
    if (!opp || !over) return
    startReview(c.history(), color, `vs ${opp.name} · ${RESULT_LABEL[over.result]}`, lastId)
  }

  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  if (!opp && !review) return <Lobby d={d} pick={pick} setPick={setPick} start={() => start()} onReview={reviewPast} />

  return review ? (
    <ReviewView r={review} setR={setReview} area={area} size={size} onExit={leave} onRematch={opp ? () => start(true) : undefined} />
  ) : (
    <GameView
      c={c} color={color} opp={opp!} size={size} area={area} slide={slide} sel={sel} targets={targets} hint={hint} promo={promo}
      over={over} thinking={thinking} myTurn={myTurn} coach={coach} marks={marks} moveList={moveList} rewarded={d.daily_rewarded}
      onSquare={clickSquare} onDrop={(f, t) => tryMove(f, t, true)} onPromote={(t) => { const pr = promo!; setPromo(null); play(pr.from, pr.to, t) }}
      onCancelPromo={() => setPromo(null)} onHint={askHint} onUndo={undo} onResign={resign} onLeave={leave} onRematch={() => start(true)}
      onReview={reviewThis} onToggleCoach={toggleCoach}
    />
  )
}

function GameView(p: {
  c: Chess; color: "w" | "b"; opp: ChessOpponent; size: number; area: React.RefObject<HTMLDivElement | null>; slide: Slide | null
  sel: Square | null; targets: Set<string>; hint: [string, string] | null; promo: { from: Square; to: Square } | null
  over: Over | null; thinking: boolean; myTurn: boolean; coach: boolean; marks: Record<number, Mark>
  moveList: React.RefObject<HTMLOListElement | null>; rewarded: number
  onSquare: (s: Square) => void; onDrop: (f: Square, t: Square) => void; onPromote: (t: string) => void; onCancelPromo: () => void
  onHint: () => void; onUndo: () => void; onResign: () => void; onLeave: () => void; onRematch: () => void; onReview: () => void
  onToggleCoach: () => void
}) {
  const { c, color, opp, over } = p
  const hist = c.history({ verbose: true })
  const last = hist[hist.length - 1]
  const mat = material(c, color)
  const pairs: [number, number | undefined][] = []
  for (let i = 0; i < hist.length; i += 2) pairs.push([i, i + 1 < hist.length ? i + 1 : undefined])
  const mine = Object.values(p.marks).filter((m) => m.kind)
  const lastMine = [...Object.values(p.marks)].sort((a, b) => b.ply - a.ply)[0]
  const arrows: Arrow[] = p.hint ? [{ from: p.hint[0], to: p.hint[1], tone: "best" }] : []

  const san = (i: number) => {
    const m = p.marks[i]
    return (
      <span>
        {hist[i].san}
        {m?.kind && <b className={cn("ml-0.5", KIND_TONE[m.kind])} title={`${KIND_LABEL[m.kind]}：更好的是 ${m.bestSan}`}>{KIND_SYMBOL[m.kind]}</b>}
      </span>
    )
  }

  return (
    <div className="h-full overflow-y-auto lg:overflow-hidden">
      <div className="mx-auto flex max-w-[1300px] flex-col gap-4 px-4 py-4 sm:px-6 lg:h-full lg:flex-row">
        <div ref={p.area} className="flex min-h-0 min-w-0 flex-col items-center justify-center lg:flex-1">
          <div className="space-y-2" style={{ width: p.size }}>
            <Captured pieces={mat.mine} side={color} plus={mat.diff < 0 ? -mat.diff : 0} />
            <ChessBoard chess={c} orientation={color} size={p.size} slide={p.slide} arrows={arrows} sel={p.sel} targets={p.targets}
              last={last ? { from: last.from, to: last.to } : null} hint={p.hint} interactive={p.myTurn} onSquare={p.onSquare} onDrop={p.onDrop}>
              {p.promo && (
                <div className="absolute inset-0 z-40 grid place-items-center bg-[rgb(3_10_22/0.7)]">
                  <div className="sys-window p-4">
                    <p className="sys-label mb-3 text-center">promote · 升變</p>
                    <div className="flex gap-2">
                      {["q", "r", "b", "n"].map((t) => (
                        <button key={t} type="button" className="chess-promo" onClick={() => p.onPromote(t)}><Piece type={t} color={color} /></button>
                      ))}
                    </div>
                    <button type="button" className="mt-3 w-full text-[12px] text-[rgb(219_232_255/0.55)] hover:text-white" onClick={p.onCancelPromo}>取消</button>
                  </div>
                </div>
              )}
              {over && (
                <div className="absolute inset-0 z-40 grid place-items-center bg-[rgb(3_10_22/0.72)]">
                  <div className={cn("sys-window w-[min(88%,380px)] p-6 text-center", over.result === "loss" && "sys-danger")}>
                    <p className="sys-label">{over.result === "win" ? "victory" : over.result === "draw" ? "draw" : "defeat"}</p>
                    <p className="sys-glow-text mt-2 text-[30px] font-bold">{over.result === "win" ? "勝利" : over.result === "draw" ? "和局" : "敗北"}</p>
                    <p className="mt-1 text-[13px] text-[rgb(219_232_255/0.7)]">{over.reason} · {Math.ceil(hist.length / 2)} 回合</p>
                    <p className="mt-3 text-[14px]">
                      {over.xp === undefined ? "結算中…" : over.xp || over.gold ? (
                        <>智力 +{over.xp} EXP{over.gold ? <> · <Gold value={over.gold} /></> : null}</>
                      ) : `今天已下滿 ${p.rewarded} 盤有獎勵的棋`}
                    </p>
                    {mine.length > 0 && (
                      <p className="mt-2 text-[12.5px] text-[rgb(219_232_255/0.65)]">
                        這盤你有 {(["blunder", "mistake", "inaccuracy"] as const).map((k) => [k, mine.filter((m) => m.kind === k).length] as const).filter(([, n]) => n).map(([k, n]) => `${KIND_LABEL[k]} ${n} 次`).join("、")}
                      </p>
                    )}
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={p.onReview}><MagnifyingGlassIcon />覆盤：看哪裡下錯</Button>
                      <Button size="sm" variant="outline" onClick={p.onRematch}><SwordIcon />再戰一局</Button>
                      <Button size="sm" variant="outline" onClick={p.onLeave}>換對手</Button>
                    </div>
                  </div>
                </div>
              )}
            </ChessBoard>
            <Captured pieces={mat.theirs} side={mat.foe} plus={mat.diff > 0 ? mat.diff : 0} />
          </div>
        </div>

        <div className="space-y-4 lg:w-[340px] lg:shrink-0 lg:overflow-y-auto">
          <Win code="OPPONENT" title={`${opp.rank} 級對手`}>
            <div className="flex gap-3">
              <Monster seed={`chess-${opp.rank}`} rank={opp.rank} dead={over?.result === "win"} />
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[16px] font-semibold"><Rank r={opp.rank} />{opp.name}</p>
                <p className="mt-1 text-[12.5px] text-[rgb(219_232_255/0.6)]">{opp.lore}</p>
                <p className="mt-1 font-mono text-[11.5px] text-[rgb(219_232_255/0.45)]">約 {opp.elo} 分 · 你執{color === "w" ? "白" : "黑"}</p>
              </div>
            </div>
            <p className={cn("mt-3 flex items-center gap-2 text-[13px]", p.thinking ? "text-[rgb(255_210_120)]" : "text-[rgb(219_232_255/0.7)]")}>
              <span className={cn("size-2 rounded-full", p.thinking ? "animate-pulse bg-[rgb(255_210_120)]" : p.myTurn ? "bg-[rgb(94_203_255)]" : "bg-[rgb(219_232_255/0.3)]")} />
              {over ? "對局結束" : p.thinking ? `${opp.name}思考中…` : p.myTurn ? (c.inCheck() ? "你被將軍了！輪到你" : "輪到你") : "等待中"}
            </p>
          </Win>

          <Win code="COACH" title="教練" aside={
            <button type="button" onClick={p.onToggleCoach} className={cn("hud-slot px-2.5 py-0.5 text-[12px]", p.coach && "on")}>{p.coach ? "即時提醒：開" : "即時提醒：關"}</button>
          }>
            {!p.coach ? (
              <p className="text-[12.5px] text-[rgb(219_232_255/0.55)]">打開後，每一步都會由引擎評估，下錯會立刻標出來並告訴你更好的走法。結束後也能用「覆盤」完整檢討。</p>
            ) : lastMine ? (
              lastMine.kind ? (
                <div className="text-[13px] leading-relaxed">
                  <p><b className={KIND_TONE[lastMine.kind]}>{KIND_LABEL[lastMine.kind]} {KIND_SYMBOL[lastMine.kind]}</b> 你走了 <b>{lastMine.san}</b></p>
                  <p className="mt-1">更好的是 <b className="text-[rgb(140_230_180)]">{lastMine.bestSan}</b>
                    <span className="text-[rgb(219_232_255/0.5)]">（勝率 {lastMine.before}% → {lastMine.after}%）</span></p>
                  {lastMine.reply && <p className="mt-1 text-[12.5px] text-[rgb(219_232_255/0.65)]">對手現在可以走 <b>{lastMine.reply}</b> 懲罰你。</p>}
                </div>
              ) : (
                <p className="text-[13px] text-[rgb(140_230_180)]">上一步 {lastMine.san} 沒問題{lastMine.bestUci === lastMine.playedUci ? "，就是引擎的首選" : ""}。</p>
              )
            ) : (
              <p className="text-[12.5px] text-[rgb(219_232_255/0.55)]">走一步，教練會告訴你這步好不好。</p>
            )}
          </Win>

          <Win code="MOVES" title="棋譜">
            <ol ref={p.moveList} className="max-h-[220px] overflow-y-auto font-mono text-[13px]">
              {pairs.map(([w, b], n) => (
                <li key={n} className="grid grid-cols-[2.5em_1fr_1fr] py-0.5 odd:bg-[rgb(94_203_255/0.04)]">
                  <span className="text-[rgb(219_232_255/0.4)]">{n + 1}.</span>
                  {san(w)}
                  {b !== undefined ? san(b) : <span />}
                </li>
              ))}
              {!pairs.length && <li className="text-[12.5px] text-[rgb(219_232_255/0.45)]">{color === "w" ? "你先走。點棋子再點目標格，或直接拖曳。" : "對手先走。"}</li>}
            </ol>
          </Win>

          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={p.onHint} disabled={!p.myTurn} className="hud-slot flex items-center justify-center gap-1.5 py-2 text-[13px] disabled:opacity-40"><LightbulbIcon className="size-4" />提示</button>
            <button type="button" onClick={p.onUndo} disabled={!p.myTurn || hist.length < 1} className="hud-slot flex items-center justify-center gap-1.5 py-2 text-[13px] disabled:opacity-40"><ArrowCounterClockwiseIcon className="size-4" />悔棋</button>
            <button type="button" onClick={p.onResign} disabled={Boolean(over)} className="hud-slot flex items-center justify-center gap-1.5 py-2 text-[13px] text-[rgb(255_150_150)] disabled:opacity-40"><FlagIcon className="size-4" />認輸</button>
          </div>
          {!over && (
            <button type="button" onClick={p.onLeave} className="w-full text-[12px] text-[rgb(219_232_255/0.45)] hover:text-white">離開棋局（不列入紀錄）</button>
          )}
        </div>
      </div>
    </div>
  )
}

function ReviewView({ r, setR, area, size, onExit, onRematch }: {
  r: Review
  setR: React.Dispatch<React.SetStateAction<Review | null>>
  area: React.RefObject<HTMLDivElement | null>
  size: number
  onExit: () => void
  onRematch?: () => void
}) {
  const { fens, uci, flags } = useMemo(() => replay(r.sans), [r.sans])
  const [slide, setSlide] = useState<Slide | null>(null)
  const go = useCallback((i: number) => {
    const n = Math.max(0, Math.min(r.sans.length, i))
    setSlide(n === r.idx + 1 ? { from: uci[n - 1].slice(0, 2), to: uci[n - 1].slice(2, 4), flags: flags[n - 1], key: Date.now() } : null)
    setR((x) => (x ? { ...x, idx: n } : x))
  }, [r.idx, r.sans.length, uci, flags, setR])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(r.idx + 1)
      else if (e.key === "ArrowLeft") go(r.idx - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, r.idx])

  const board = useMemo(() => new Chess(fens[r.idx]), [fens, r.idx])
  const last = r.idx > 0 ? { from: uci[r.idx - 1].slice(0, 2), to: uci[r.idx - 1].slice(2, 4) } : null
  const byPly = Object.fromEntries((r.marks ?? []).map((m) => [m.ply, m]))
  const here = byPly[r.idx] // the player's move about to be played from this position
  const arrows: Arrow[] = here?.kind
    ? [{ from: here.playedUci.slice(0, 2), to: here.playedUci.slice(2, 4), tone: "played" }, { from: here.bestUci.slice(0, 2), to: here.bestUci.slice(2, 4), tone: "best" }]
    : []
  const prev = byPly[r.idx - 1] // just played: show how the opponent can punish it
  if (prev?.kind && prev.replyUci) arrows.push({ from: prev.replyUci.slice(0, 2), to: prev.replyUci.slice(2, 4), tone: "threat" })
  const ev = r.evals[r.idx]
  const whiteWin = ev ? winPct(ev.white) : 50
  const flagged = (r.marks ?? []).filter((m) => m.kind)
  const counts = (["blunder", "mistake", "inaccuracy"] as const).map((k) => [k, flagged.filter((m) => m.kind === k).length] as const)
  const total = r.sans.length + 1
  const mat = material(board, r.color)

  return (
    <div className="h-full overflow-y-auto lg:overflow-hidden">
      <div className="mx-auto flex max-w-[1300px] flex-col gap-4 px-4 py-4 sm:px-6 lg:h-full lg:flex-row">
        <div ref={area} className="flex min-h-0 min-w-0 flex-col items-center justify-center lg:flex-1">
          <div className="space-y-2" style={{ width: size }}>
            {/* evaluation bar: white's winning chance at this position */}
            <div className="flex h-6 items-center gap-2">
              <div className="relative h-2.5 flex-1 overflow-hidden border border-[rgb(94_203_255/0.35)] bg-[#0b1626]">
                <i className="absolute inset-y-0 left-0 bg-[#e8f3ff] transition-[width] duration-300" style={{ width: `${whiteWin}%` }} />
              </div>
              <span className="w-24 text-right font-mono text-[11.5px] text-[rgb(219_232_255/0.6)]">
                {ev ? `白 ${Math.round(whiteWin)}%` : "分析中…"}
              </span>
            </div>
            <ChessBoard chess={board} orientation={r.color} size={size} slide={slide} arrows={arrows} last={last} />
            <div className="flex h-6 items-center justify-between">
              <Captured pieces={mat.theirs} side={mat.foe} plus={mat.diff > 0 ? mat.diff : 0} />
              <div className="flex gap-1">
                {[
                  [CaretDoubleLeftIcon, 0, "第一手"], [CaretLeftIcon, r.idx - 1, "上一手（←）"], [CaretRightIcon, r.idx + 1, "下一手（→）"], [CaretDoubleRightIcon, r.sans.length, "最後"],
                ].map(([Icon, to, label], i) => {
                  const I = Icon as typeof CaretLeftIcon
                  return <button key={i} type="button" onClick={() => go(to as number)} className="hud-icon !size-7" aria-label={label as string} title={label as string}><I className="size-4" /></button>
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:w-[360px] lg:shrink-0 lg:overflow-y-auto">
          <Win code="REVIEW" title={r.title} aside={<button type="button" onClick={onExit} className="sys-label hover:text-white">exit</button>}>
            {r.marks === null ? (
              <div>
                <p className="text-[13px]">引擎正在逐步分析… {r.done}/{total}</p>
                <div className="sys-bar mt-2"><i style={{ width: `${(r.done / total) * 100}%` }} /></div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div><p className="sys-label text-[9.5px]">accuracy</p><p className="sys-glow-text font-mono text-[22px]">{accuracy(r.marks)}</p></div>
                  {counts.map(([k, n]) => (
                    <div key={k}><p className="sys-label text-[9.5px]">{KIND_LABEL[k]}</p><p className={cn("font-mono text-[22px]", n ? KIND_TONE[k] : "text-[rgb(219_232_255/0.4)]")}>{n}</p></div>
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-[rgb(219_232_255/0.45)]">準確度與分類依引擎評估的勝率變化：掉 30% 以上是失誤、20% 錯著、10% 不精確。</p>
              </>
            )}
          </Win>

          {here?.kind && (
            <Win code="THIS MOVE" title={`第 ${Math.floor(here.ply / 2) + 1} 回合`}>
              <div className="text-[13.5px] leading-relaxed">
                <p><b className={KIND_TONE[here.kind]}>{KIND_LABEL[here.kind]} {KIND_SYMBOL[here.kind]}</b> 你走了 <b>{here.san}</b>
                  <span className="text-[rgb(219_232_255/0.5)]">（勝率 {here.before}% → {here.after}%）</span></p>
                <p className="mt-1">更好的是 <b className="text-[rgb(140_230_180)]">{here.bestSan}</b></p>
                {here.line.length > 1 && <p className="mt-1 font-mono text-[12.5px] text-[rgb(219_232_255/0.65)]">引擎的走法：{here.line.join(" ")}</p>}
                {here.reply && <p className="mt-1 text-[12.5px] text-[rgb(255_170_120)]">走 {here.san} 之後，對手可以用 {here.reply} 懲罰。</p>}
                <p className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-[rgb(219_232_255/0.5)]">
                  <span><i className="mr-1 inline-block h-1 w-4 bg-[#ff6b7a] align-middle" />你走的</span>
                  <span><i className="mr-1 inline-block h-1 w-4 bg-[#4be3a0] align-middle" />更好的</span>
                </p>
              </div>
            </Win>
          )}
          {prev?.kind && !here?.kind && (
            <Win code="PUNISH" title="對手的機會">
              <p className="text-[13px] leading-relaxed">剛才的 <b>{prev.san}</b> 讓對手可以走 <b className="text-[rgb(255_170_120)]">{prev.reply}</b>（橘色箭頭）。</p>
            </Win>
          )}

          <Win code="MISTAKES" title="你下錯的地方">
            {r.marks === null ? (
              <p className="text-[12.5px] text-[rgb(219_232_255/0.5)]">分析完會列在這裡。</p>
            ) : flagged.length ? (
              <ul className="space-y-1">
                {flagged.map((m) => (
                  <li key={m.ply}>
                    <button type="button" onClick={() => go(m.ply)} className={cn("hud-slot flex w-full items-baseline gap-2 px-2.5 py-1.5 text-left text-[13px]", r.idx === m.ply && "on")}>
                      <span className="w-9 shrink-0 font-mono text-[11.5px] text-[rgb(219_232_255/0.45)]">{Math.floor(m.ply / 2) + 1}{m.ply % 2 ? "…" : "."}</span>
                      <span className="min-w-0 flex-1">
                        <b>{m.san}</b><b className={cn("ml-0.5", KIND_TONE[m.kind!])}>{KIND_SYMBOL[m.kind!]}</b>
                        <span className="ml-1.5 text-[12px] text-[rgb(219_232_255/0.6)]">→ {m.bestSan}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[rgb(219_232_255/0.45)]">−{m.drop}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[rgb(140_230_180)]">這盤沒有明顯的失誤，下得很好！</p>
            )}
          </Win>

          <Win code="MOVES" title="棋譜（點一手跳過去）">
            <ol className="max-h-[200px] overflow-y-auto font-mono text-[13px]">
              {Array.from({ length: Math.ceil(r.sans.length / 2) }, (_, n) => (
                <li key={n} className="grid grid-cols-[2.5em_1fr_1fr] py-0.5 odd:bg-[rgb(94_203_255/0.04)]">
                  <span className="text-[rgb(219_232_255/0.4)]">{n + 1}.</span>
                  {[2 * n, 2 * n + 1].map((i) => i < r.sans.length ? (
                    <button key={i} type="button" onClick={() => go(i + 1)} className={cn("text-left hover:text-white", r.idx === i + 1 && "text-[rgb(94_203_255)]")}>
                      {r.sans[i]}{byPly[i]?.kind && <b className={cn("ml-0.5", KIND_TONE[byPly[i].kind!])}>{KIND_SYMBOL[byPly[i].kind!]}</b>}
                    </button>
                  ) : <span key={i} />)}
                </li>
              ))}
            </ol>
          </Win>
          <div className="flex gap-2">
            {onRematch && <Button size="sm" onClick={onRematch}><SwordIcon />再戰一局</Button>}
            <Button size="sm" variant="outline" onClick={onExit}>回到大廳</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Captured({ pieces, side, plus }: { pieces: string[]; side: "w" | "b"; plus: number }) {
  return (
    <div className="flex h-6 items-center gap-0.5 text-[18px] leading-none">
      {[...pieces].sort((a, b) => VALUE[b] - VALUE[a]).map((t, i) => <span key={i} className="opacity-80"><Piece type={t} color={side} /></span>)}
      {plus > 0 && <span className="ml-2 font-mono text-[12px] text-[rgb(219_232_255/0.6)]">+{plus}</span>}
    </div>
  )
}

function Lobby({ d, pick, setPick, start, onReview }: {
  d: ChessData
  pick: { rank: string; color: "w" | "b" | "random" }
  setPick: (p: { rank: string; color: "w" | "b" | "random" }) => void
  start: () => void
  onReview: (id: string) => void
}) {
  const left = Math.max(0, d.daily_rewarded - d.today_games)
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <p className="text-[13px] text-[rgb(219_232_255/0.65)]">
          棋盤競技場：挑一位對手下一盤西洋棋。贏了拿智力經驗值和金幣，和局一半，輸了也有 5 點經驗。每天前 {d.daily_rewarded} 盤有獎勵（今天還剩 {left} 盤）。
        </p>

        <Win code="CHALLENGERS" title="選擇對手" aside={<span className="font-mono text-[12px] text-[rgb(219_232_255/0.55)]">戰績 {d.totals.win} 勝 {d.totals.draw} 和 {d.totals.loss} 負</span>}>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {d.opponents.map((o) => (
              <button
                key={o.rank}
                type="button"
                onClick={() => setPick({ ...pick, rank: o.rank })}
                className={cn("flex flex-col gap-2 border p-4 text-left transition-colors", pick.rank === o.rank ? "border-[rgb(94_203_255)] bg-[rgb(94_203_255/0.08)]" : "border-[rgb(94_203_255/0.22)] hover:border-[rgb(94_203_255/0.5)]")}
              >
                <div className="flex items-center gap-3">
                  <Monster seed={`chess-${o.rank}`} rank={o.rank} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[15px] font-semibold"><Rank r={o.rank} />{o.name}</p>
                    <p className="mt-0.5 font-mono text-[11.5px] text-[rgb(219_232_255/0.45)]">約 {o.elo} 分</p>
                    <p className="mt-1 text-[12px] text-[rgb(219_232_255/0.6)]">{o.lore}</p>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between text-[12px] text-[rgb(219_232_255/0.6)]">
                  <span>勝利 +{o.xp} EXP · <Gold value={o.gold} /></span>
                  <span className="font-mono">{o.record.win}-{o.record.draw}-{o.record.loss}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[rgb(94_203_255/0.2)] pt-4">
            <span className="sys-label">side</span>
            {(["w", "b", "random"] as const).map((x) => (
              <button key={x} type="button" onClick={() => setPick({ ...pick, color: x })} className={cn("hud-slot px-3 py-1 text-[13px]", pick.color === x && "on")}>
                {x === "w" ? "執白（先走）" : x === "b" ? "執黑" : "隨機"}
              </button>
            ))}
            <span className="flex-1" />
            <Button onClick={start}><SwordIcon />開始對戰</Button>
          </div>
        </Win>

        <Win code="BATTLE LOG" title="對戰紀錄">
          {d.history.length ? (
            <ul className="space-y-1.5">
              {d.history.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                  <Rank r={g.rank} />
                  <span className="min-w-0 flex-1 truncate">{g.opponent} <span className="text-[rgb(219_232_255/0.45)]">· 執{g.color === "w" ? "白" : "黑"} · {Math.ceil(g.plies / 2)} 回合 · {g.reason}</span></span>
                  <span className={cn("w-6 text-center font-semibold", g.result === "win" ? "text-[rgb(140_230_180)]" : g.result === "loss" ? "text-[rgb(255_150_150)]" : "text-[rgb(219_232_255/0.7)]")}>{RESULT_LABEL[g.result]}</span>
                  {g.review ? (
                    <span className="w-36 text-right font-mono text-[11.5px] text-[rgb(219_232_255/0.6)]" title="準確度 · 失誤 / 錯著 / 不精確">
                      {g.review.accuracy}% · <span className={g.review.blunders ? KIND_TONE.blunder : ""}>{g.review.blunders}</span>/<span className={g.review.mistakes ? KIND_TONE.mistake : ""}>{g.review.mistakes}</span>/{g.review.inaccuracies}
                    </span>
                  ) : (
                    <span className="w-36 text-right text-[12px] text-[rgb(219_232_255/0.55)]">{g.xp ? `+${g.xp} EXP` : "—"}{g.gold ? ` · ${g.gold}G` : ""}</span>
                  )}
                  {g.plies > 1 && (
                    <button type="button" onClick={() => onReview(g.id)} className="flex items-center gap-1 text-[12px] text-[rgb(94_203_255)] hover:text-white">
                      <MagnifyingGlassIcon className="size-3.5" />覆盤
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[rgb(219_232_255/0.5)]">還沒有對戰紀錄。從 E 級的木樁兵開始吧。</p>
          )}
        </Win>
      </div>
    </div>
  )
}
