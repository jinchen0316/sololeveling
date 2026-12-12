import { useEffect, useRef, type ReactNode } from "react"
import type { Route } from "@/lib/router"

// 狀態 is one page: the status overview, today's brief, the body (體質), and skills & job, one after another.
// #/vit and #/skills still work: they open this page scrolled to that section.
export function StatusHub({ route, status, brief, body, skills }: { route: Route; status: ReactNode; brief: ReactNode; body: ReactNode; skills: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const id = route.view === "vit" ? "sec-vit" : route.view === "skills" ? "sec-skills" : null
    const el = id ? document.getElementById(id) : null
    if (el) el.scrollIntoView({ block: "start" })
    else scroller.current?.scrollTo({ top: 0 })
  }, [route.view])

  const head = (id: string, code: string, label: string) => (
    <div id={id} className="mx-auto flex max-w-[1100px] scroll-mt-2 items-center gap-3 px-4 pt-8 sm:px-6">
      <span className="hud-diamond" aria-hidden />
      <span className="sys-label sys-glow-text">{code}</span>
      <span className="text-[14px] text-[rgb(219_232_255/0.8)]">{label}</span>
      <span className="h-px flex-1 bg-[rgb(94_203_255/0.25)]" />
    </div>
  )

  return (
    <div ref={scroller} className="hub-stack h-full overflow-y-auto">
      <section>{status}</section>
      <section className="mx-auto max-w-[1100px] px-4 pt-6 sm:px-6">{brief}</section>
      {head("sec-vit", "VITALITY", "體質")}
      <section>{body}</section>
      {head("sec-skills", "SKILL", "技能與職業")}
      <section className="pb-10">{skills}</section>
    </div>
  )
}
