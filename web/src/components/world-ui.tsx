import type { ReactNode } from "react"
import { CoinsIcon } from "@phosphor-icons/react"
import { cn } from "@/lib/utils"

/** A system window with title bar, used by every world page. */
export function Win({ code, title, aside, children, className, tone }: {
  code: string
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
  tone?: "shadow" | "danger"
}) {
  return (
    <section className={cn("sys-window p-4 md:p-5", tone === "shadow" && "sys-shadow", tone === "danger" && "sys-danger", className)}>
      <span className="sys-corner tl" />
      <span className="sys-corner br" />
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="hud-diamond" aria-hidden />
        <span className="sys-label sys-glow-text">{code}</span>
        <span className="min-w-0 text-[13px] text-[rgb(219_232_255/0.75)]">{title}</span>
        <span className="flex-1" />
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Gold({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono tabular-nums text-[rgb(255_210_120)]", className)}>
      <CoinsIcon weight="fill" className="size-[1.05em]" />
      {value.toLocaleString()}
    </span>
  )
}

export function Rank({ r, className }: { r: string; className?: string }) {
  return <span className={cn("shadow-rank text-[12px]", r, className)}>{r}</span>
}

export function Bar({ pct, tone }: { pct: number; tone?: "hp" | "xp" }) {
  return (
    <div className={cn("sys-bar", tone === "hp" && "hp")}>
      <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  )
}

/** An original monster glyph, varied by its id: a jagged core with eyes. */
export function Monster({ seed, rank, dead }: { seed: string; rank: string; dead?: boolean }) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const spikes = 7 + (h % 5)
  const pts = Array.from({ length: spikes * 2 }, (_, i) => {
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? 22 + ((h >> i) % 6) : 34 + ((h >> (i + 3)) % 8)
    return `${50 + Math.cos(a) * r},${50 + Math.sin(a) * r}`
  }).join(" ")
  const color = { E: "120 220 160", D: "94 203 255", C: "170 130 255", B: "255 150 90", A: "255 90 110", S: "255 210 120" }[rank] ?? "94 203 255"
  return (
    <svg viewBox="0 0 100 100" className={cn("monster h-20 w-20 shrink-0", dead && "dead")} style={{ ["--mc" as string]: color }} aria-hidden>
      <polygon points={pts} fill={`rgb(${color} / 0.16)`} stroke={`rgb(${color})`} strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="50" cy="50" r="15" fill={`rgb(${color} / 0.25)`} />
      <ellipse className="eye" cx="43" cy="48" rx="3.6" ry={dead ? 0.8 : 2.6} fill="#fff" />
      <ellipse className="eye" cx="57" cy="48" rx="3.6" ry={dead ? 0.8 : 2.6} fill="#fff" />
    </svg>
  )
}

