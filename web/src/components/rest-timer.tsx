import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { MinusIcon, PauseIcon, PlayIcon, PlusIcon, TimerIcon, XIcon, ArrowCounterClockwiseIcon, CheckIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

// ── one rest timer for the whole app: counts down from an end timestamp, so it stays right in background tabs ──
type State = { endAt: number | null; left: number | null; duration: number; sets: number; exercise: string; open: boolean; firedFor: number | null }
const KEY = "vault-agent-rest-timer"
const PRESETS = [30, 60, 90, 120, 180]

function initial(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null") as State | null
    if (s) return { ...s, open: s.open && (s.endAt !== null || s.left !== null) }
  } catch {
    /* fresh */
  }
  return { endAt: null, left: null, duration: 90, sets: 0, exercise: "", open: false, firedFor: null }
}

let state: State = initial()
const subs = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* fine */
  }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f))
export const useTimer = () => useSyncExternalStore(subscribe, () => state)

export const timer = {
  start: (sec = state.duration) => set({ duration: sec, endAt: Date.now() + sec * 1000, left: null, open: true, firedFor: null }),
  pause: () => state.endAt && set({ left: Math.max(0, state.endAt - Date.now()), endAt: null }),
  resume: () => state.left !== null && set({ endAt: Date.now() + state.left, left: null }),
  reset: () => set({ endAt: null, left: null }),
  add: (sec: number) => {
    if (state.endAt) set({ endAt: Math.max(Date.now(), state.endAt + sec * 1000) })
    else if (state.left !== null) set({ left: Math.max(0, state.left + sec * 1000) })
    else set({ duration: Math.max(10, state.duration + sec) })
  },
  /** finished a set: count it and start resting */
  done: () => {
    set({ sets: state.sets + 1 })
    timer.start(state.duration)
  },
  setExercise: (exercise: string) => set({ exercise }),
  clearSets: () => set({ sets: 0 }),
  open: (open: boolean) => set({ open }),
}

function remaining(s: State, now: number): number | null {
  if (s.endAt) return Math.max(0, s.endAt - now)
  return s.left
}
const fmt = (ms: number) => {
  const t = Math.ceil(ms / 1000)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [active])
  return now
}

function beep(times = 3) {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 880
      o.connect(g)
      g.connect(ctx.destination)
      const t = ctx.currentTime + i * 0.28
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.4, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
      o.start(t)
      o.stop(t + 0.22)
    }
  } catch {
    /* no audio */
  }
}

/** The countdown itself: ring, presets, ±15 s, start/pause, set counter, and writing the sets into the daily log. */
export function RestTimerPanel({ compact }: { compact?: boolean }) {
  const s = useTimer()
  const running = s.endAt !== null
  const now = useNow(running)
  const left = remaining(s, now)
  const total = s.duration * 1000
  const shown = left ?? total
  const pct = left === null ? 1 : Math.max(0, Math.min(1, left / total))
  const R = compact ? 46 : 64
  const C = 2 * Math.PI * R
  const [logging, setLogging] = useState(false)

  const writeLog = async () => {
    if (!s.sets) return
    setLogging(true)
    try {
      await api.addLog("運動", `${s.exercise.trim() || "重量訓練"} ${s.sets} 組`)
      notify("已記錄到今天的運動", `${s.exercise.trim() || "重量訓練"} ${s.sets} 組`)
      timer.clearSets()
      window.dispatchEvent(new Event("focus"))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setLogging(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <svg viewBox={`0 0 ${2 * R + 12} ${2 * R + 12}`} className={cn("shrink-0", compact ? "size-28" : "size-40")} aria-hidden>
          <circle cx={R + 6} cy={R + 6} r={R} fill="none" stroke="rgb(94 203 255 / 0.15)" strokeWidth={6} />
          <circle cx={R + 6} cy={R + 6} r={R} fill="none" stroke={left !== null && left < 10000 ? "#ffd278" : "rgb(94 203 255)"} strokeWidth={6}
            strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform={`rotate(-90 ${R + 6} ${R + 6})`}
            style={{ transition: "stroke-dashoffset 200ms linear", filter: "drop-shadow(0 0 6px rgb(94 203 255 / 0.6))" }} />
          <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="fill-white font-mono" style={{ fontSize: compact ? 22 : 30 }}>{fmt(shown)}</text>
        </svg>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => timer.start(p)} className={cn("hud-slot px-2 py-0.5 font-mono text-[12px]", s.duration === p && "on")}>{`${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")}`}</button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => timer.add(-15)} className="hud-icon !size-8" aria-label="減 15 秒"><MinusIcon className="size-4" /></button>
            {running ? (
              <button type="button" onClick={timer.pause} className="hud-slot flex flex-1 items-center justify-center gap-1.5 py-1.5 text-[13px]"><PauseIcon className="size-4" weight="fill" />暫停</button>
            ) : left !== null && left > 0 ? (
              <button type="button" onClick={timer.resume} className="hud-slot on flex flex-1 items-center justify-center gap-1.5 py-1.5 text-[13px]"><PlayIcon className="size-4" weight="fill" />繼續</button>
            ) : (
              <button type="button" onClick={() => timer.start()} className="hud-slot on flex flex-1 items-center justify-center gap-1.5 py-1.5 text-[13px]"><PlayIcon className="size-4" weight="fill" />開始休息</button>
            )}
            <button type="button" onClick={() => timer.add(15)} className="hud-icon !size-8" aria-label="加 15 秒"><PlusIcon className="size-4" /></button>
            <button type="button" onClick={timer.reset} className="hud-icon !size-8" aria-label="歸零"><ArrowCounterClockwiseIcon className="size-4" /></button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-[rgb(94_203_255/0.18)] pt-3">
        <input className="hud-input min-w-0 flex-1 py-1 text-[13px]" placeholder="動作（例如：深蹲 80kg）" value={s.exercise} onChange={(e) => timer.setExercise(e.target.value)} />
        <button type="button" onClick={timer.done} className="hud-slot flex items-center gap-1 px-3 py-1 text-[13px] text-[rgb(140_230_180)]" title="完成一組並開始休息">
          <CheckIcon className="size-4" />完成一組
        </button>
      </div>
      <div className="flex items-center gap-3 text-[12.5px] text-[rgb(219_232_255/0.65)]">
        <span>已完成 <b className="sys-glow-text font-mono text-[15px]">{s.sets}</b> 組</span>
        {s.sets > 0 && (
          <>
            <button type="button" onClick={timer.clearSets} className="text-[rgb(219_232_255/0.45)] hover:text-white">清除</button>
            <span className="flex-1" />
            <button type="button" onClick={writeLog} disabled={logging} className="text-[rgb(94_203_255)] hover:text-white disabled:opacity-40">寫進今天的運動紀錄</button>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * Always mounted (in the shell): rings when a rest ends — beep, vibration, notice — wherever you are,
 * keeps the phone screen awake while counting, and shows a small floating timer away from the 體質 page.
 */
export function RestTimerDock({ hidden }: { hidden: boolean }) {
  const s = useTimer()
  const running = s.endAt !== null
  const now = useNow(running)
  const left = remaining(s, now)
  const lock = useRef<{ release: () => Promise<void> } | null>(null)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    if (s.endAt && left === 0 && s.firedFor !== s.endAt) {
      set({ firedFor: s.endAt, endAt: null, left: 0 })
      beep()
      try {
        navigator.vibrate?.([300, 150, 300, 150, 300])
      } catch {
        /* no vibration */
      }
      notify("休息結束，下一組！", s.exercise ? `${s.exercise} · 第 ${s.sets + 1} 組` : undefined)
    }
  }, [left, s.endAt, s.firedFor, s.exercise, s.sets])

  useEffect(() => {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock
    if (running && wl && !lock.current) wl.request("screen").then((l) => (lock.current = l), () => undefined)
    if (!running && lock.current) {
      lock.current.release().catch(() => undefined)
      lock.current = null
    }
  }, [running])

  if (hidden || !s.open || (left === null && !expanded)) return null
  return (
    <div className="sys-window !fixed right-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 w-[min(340px,calc(100vw-1.5rem))] md:right-6 md:bottom-6">
      {expanded ? (
        <div className="p-4">
          <div className="mb-2 flex items-center gap-2">
            <TimerIcon className="size-4 text-[rgb(94_203_255)]" />
            <span className="sys-label flex-1">rest timer</span>
            <button type="button" onClick={() => setExpanded(false)} className="text-[12px] text-[rgb(219_232_255/0.5)] hover:text-white">收合</button>
            <button type="button" onClick={() => { timer.reset(); timer.open(false); setExpanded(false) }} className="hud-icon !size-7" aria-label="關閉"><XIcon className="size-3.5" /></button>
          </div>
          <RestTimerPanel compact />
        </div>
      ) : (
        <button type="button" onClick={() => setExpanded(true)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
          <TimerIcon className={cn("size-5", running ? "text-[rgb(94_203_255)]" : "text-[rgb(255_210_120)]")} />
          <span className="font-mono text-[20px] text-white">{fmt(left ?? 0)}</span>
          <span className="flex-1 text-[12px] text-[rgb(219_232_255/0.6)]">{running ? "組間休息中" : left === 0 ? "休息結束" : "已暫停"}{s.sets ? ` · ${s.sets} 組` : ""}</span>
          {running ? <PauseIcon className="size-4" onClick={(e) => { e.stopPropagation(); timer.pause() }} /> : <PlayIcon className="size-4" onClick={(e) => { e.stopPropagation(); left ? timer.resume() : timer.start() }} />}
        </button>
      )}
    </div>
  )
}
