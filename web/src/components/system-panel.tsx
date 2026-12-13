import { useEffect, useRef, useState } from "react"
import { CaretDownIcon, CheckIcon, FlameIcon, LockSimpleIcon, PlusIcon } from "@phosphor-icons/react"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type LevelUp } from "@/lib/api"
import { STATIC } from "@/lib/features"
import { openQuickLog } from "@/lib/quick-log"
import { QUEST_KIND } from "@/static/game"
import { timeAgo } from "@/lib/format"
import { href } from "@/lib/router"
import { Gold } from "@/components/world-ui"
import { notify } from "@/lib/world"
import { cn } from "@/lib/utils"

const LEVEL_KEY = "vault-system-level"

/** 升級系統: a holographic status window. Earned only from what the user writes and logs in their own notes. */
export function SystemPanel({ vaultName }: { vaultName: string }) {
  const [d, setD] = useState<LevelUp | null>(null)
  const [open, setOpen] = useState(false)
  const [levelUp, setLevelUp] = useState<number | null>(null)
  const timer = useRef<number>(0)

  const reload = () => api.levelup().then(setD, () => undefined)
  const allocate = async (stat: string) => {
    try {
      await api.worldAction("allocate", { stat })
      notify(`${stat} +1`)
      reload()
    } catch (e) {
      notify((e as Error).message)
    }
  }

  useEffect(() => {
    const load = () =>
      api.levelup().then((v) => {
        setD(v)
        for (const s of v.new_skills) notify(`習得技能「${s}」`)
        // Celebrate when the level went up since the last time this window was seen.
        let seen = 0
        try {
          seen = Number(localStorage.getItem(LEVEL_KEY) || 0)
          localStorage.setItem(LEVEL_KEY, String(v.level))
        } catch {
          /* storage may be unavailable */
        }
        if (seen && v.level > seen) {
          setLevelUp(v.level)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => setLevelUp(null), 2600)
        }
      }, () => undefined)
    load()
    window.addEventListener("focus", load) // pick up writing done in Obsidian
    return () => {
      window.removeEventListener("focus", load)
      window.clearTimeout(timer.current)
    }
  }, [])

  if (!d) return <Skeleton className="h-56 bg-subtle" />

  const span = Math.max(1, d.level_next - d.level_floor)
  const pct = Math.min(100, Math.round(((d.xp - d.level_floor) / span) * 100))
  const maxPts = Math.max(...d.stats.map((s) => s.points))
  const doneCount = d.quests.filter((q) => q.done).length
  const vaultLink = `obsidian://open?vault=${encodeURIComponent(vaultName)}`
  const code = Object.fromEntries(d.stats.map((s) => [s.name, s.code]))

  return (
    <section className="sys-window" aria-label="升級系統">
      <span className="sys-corner tl" />
      <span className="sys-corner tr" />
      <span className="sys-corner bl" />
      <span className="sys-corner br" />

      {levelUp && (
        <div className="sys-levelup" role="status">
          <div className="text-center">
            <p className="sys-label">level up</p>
            <p className="sys-glow-text mt-1 font-mono text-[40px] leading-none font-semibold">Lv.{levelUp}</p>
          </div>
        </div>
      )}

      {/* header */}
      <div className="flex items-center gap-2 px-6 pt-5">
        <span className="sys-dot" />
        <span className="sys-label">system</span>
        <span className="flex-1" />
        <span className="sys-label opacity-70">since {d.started.replaceAll("-", ".")}</span>
      </div>

      {/* level */}
      <div className="flex items-center gap-5 px-6 pt-5 pb-6">
        <div className="sys-rank" aria-label={`${d.rank} 級`}>
          <span>
            <span className="text-center">
              <span className="sys-glow-text block font-mono text-[26px] leading-none font-semibold">{d.rank}</span>
              <span className="sys-label mt-1 block text-[8.5px]">rank</span>
            </span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <span className="sys-label">level</span>
            <span className="sys-glow-text font-mono text-[30px] leading-none font-semibold tabular-nums">{d.level}</span>
            <span className="flex-1" />
            {d.streak > 0 && (
              <span className="flex items-center gap-1 font-mono text-[12px] tabular-nums" title={`最長 ${d.best_streak} 天`}>
                <FlameIcon weight="fill" className="size-3.5 text-[rgb(255_170_90)]" />
                {d.streak} DAYS
              </span>
            )}
          </div>
          <div className="sys-bar mt-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="經驗值">
            <i style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[rgb(219_232_255/0.6)] tabular-nums">
            <span>EXP {d.xp - d.level_floor} / {span}</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
            <a href={href({ view: "shop" })} className="hover:underline"><Gold value={d.gold} /></a>
            <a href={href({ view: "skills" })} className="text-[rgb(219_232_255/0.75)] hover:underline">
              <span className="sys-label mr-1.5">job</span>
              {d.job ? d.job.name : "無（Lv.10 可轉職）"}
            </a>
            {d.boost_today && <span className="sys-label !text-[rgb(255_210_120)]">exp ×1.5</span>}
          </div>
        </div>
      </div>

      <div className="sys-rule mx-6" />

      {/* daily quests */}
      <div className="px-6 py-5">
        <div className="flex items-baseline justify-between">
          <p className="sys-label">daily quest</p>
          <span className={cn("font-mono text-[11.5px] tabular-nums", d.cleared_today ? "sys-glow-text" : "text-[rgb(219_232_255/0.55)]")}>
            {d.cleared_today ? "CLEAR  +100 EXP" : `${doneCount} / ${d.quests.length}`}
          </span>
        </div>
        <ul className="mt-3 space-y-1">
          {d.quests.map((q) => (
            <li key={q.id}>
              <a
                href={STATIC ? "#/today" : q.id === "journal" ? href({ view: "writing" }) : q.id === "knowledge" ? vaultLink : obsidianUrl(vaultName, d.daily_note)}
                onClick={(e) => {
                  if (STATIC) {
                    e.preventDefault()
                    return openQuickLog(QUEST_KIND[q.id])
                  }
                  if (q.id === "knowledge" || q.id === "journal") return
                  // Add the 日記 section and log lines to today's note first, then open it.
                  e.preventDefault()
                  void api.levelupDaily().then((r) => (window.location.href = obsidianUrl(vaultName, r.path)))
                }}
                className="sys-quest -mx-2 flex items-center gap-3 px-2 py-2"
              >
                <span className={cn("sys-check", q.done && "on")}>{q.done && <CheckIcon weight="bold" className="size-3" />}</span>
                <span className={cn("flex-1 text-[14.5px]", q.done && "text-[rgb(219_232_255/0.45)] line-through")}>{q.title}</span>
                <span className="font-mono text-[12px] text-[rgb(219_232_255/0.7)] tabular-nums">
                  {Math.min(q.progress, q.goal).toLocaleString()}
                  <span className="text-[rgb(219_232_255/0.4)]"> / {q.goal.toLocaleString()} {q.unit}</span>
                </span>
                <span className="sys-label w-8 text-right text-[9.5px]">{code[q.stat] ?? q.stat}</span>
              </a>
            </li>
          ))}
        </ul>
        {d.exercise_today.items.length > 0 && (
          <p className="mt-2 pl-7 text-[12px] text-[rgb(219_232_255/0.55)]">今天的運動：{d.exercise_today.items.join("、")}</p>
        )}
        <p className="mt-2 pl-7 text-[12px] leading-relaxed text-[rgb(219_232_255/0.42)]">
          {STATIC ? "點任務就能記錄，例如「跑步 30 分」。每天的第三個任務會輪替。" : "日記在工作檯寫；其他在每日筆記用一行記錄，例如「- 運動：跑步 30 分」。點任務會開好今天的筆記。"}
        </p>
      </div>

      <div className="sys-rule mx-6" />

      {/* stats */}
      {d.spare_points > 0 && (
        <p className="px-6 pt-4 text-[12.5px] text-[rgb(255_210_120)]">
          <span className="sys-label mr-2 !text-[rgb(255_210_120)]">ability points</span>還有 {d.spare_points} 點能力點可以分配，按屬性旁的 ＋。
        </p>
      )}
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 px-6 py-5 sm:grid-cols-4">
        {d.stats.map((s) => (
          <div key={s.name} title={`${s.source}
累積 ${s.xp} EXP，今天 +${s.today}${s.allocated ? `，已分配 ${s.allocated} 點` : ""}`}>
            <div className="flex items-baseline justify-between">
              <span className="text-[12.5px] text-[rgb(219_232_255/0.75)]">
                <span className="sys-label mr-1.5 hidden text-[9.5px] sm:inline">{s.code}</span>
                {s.name}
              </span>
              <span className="flex items-center gap-1">
                <span className="sys-glow-text font-mono text-[17px] font-semibold tabular-nums">{s.points}</span>
                {d.spare_points > 0 && (
                  <button type="button" onClick={() => allocate(s.name)} className="hud-icon !size-5" aria-label={`${s.name} 加一點`}>
                    <PlusIcon className="size-3" />
                  </button>
                )}
              </span>
            </div>
            <div className="sys-stat-bar mt-2">
              <i style={{ width: `${(s.points / maxPts) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="sys-label flex w-full items-center justify-center gap-1.5 border-t border-[rgb(94_203_255/0.25)] py-3 hover:bg-[rgb(94_203_255/0.06)]"
      >
        record
        <CaretDownIcon className={cn("size-3 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="rise-in space-y-6 border-t border-[rgb(94_203_255/0.25)] px-6 py-5">
          <div>
            <p className="sys-label">last 28 days</p>
            <div className="mt-2.5 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1">
              {d.calendar.map((c) => (
                <span
                  key={c.day}
                  title={`${c.day}${c.before_start ? "（覺醒前）" : c.cleared ? "：完成" : c.shielded ? "：護符保護" : c.penalty ? "：懲罰" : ""}${c.chars ? `，寫了 ${c.chars} 字` : ""}${c.minutes ? `，運動 ${c.minutes} 分` : ""}`}
                  className={cn("sys-cell", c.before_start ? "off" : c.cleared || c.shielded ? "on" : c.penalty ? "penalty" : c.chars || c.minutes ? "some" : "")}
                />
              ))}
            </div>
          </div>

          <div>
            <p className="sys-label">
              titles {d.titles.filter((t) => t.earned).length} / {d.titles.length}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {d.titles.map((t) => (
                <span key={t.id} title={t.description} className={cn("sys-badge inline-flex h-6 items-center gap-1 px-2 text-[12px]", !t.earned && "locked")}>
                  {!t.earned && <LockSimpleIcon className="size-3" />}
                  {t.name}
                </span>
              ))}
            </div>
          </div>

          {d.log.length > 0 && (
            <div>
              <p className="sys-label">log</p>
              <ul className="mt-2 space-y-1">
                {d.log.map((e, i) => (
                  <li key={i} className="flex gap-3 text-[13px]">
                    <span className="sys-glow-text w-16 shrink-0 font-mono text-[12px] tabular-nums">+{e.xp}</span>
                    <span className="min-w-0 flex-1 truncate text-[rgb(219_232_255/0.75)]">{e.title}</span>
                    <span className="shrink-0 text-[12px] text-[rgb(219_232_255/0.45)]">{timeAgo(e.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[12px] leading-relaxed text-[rgb(219_232_255/0.45)]">
            {d.stats.map((s) => `${s.name}：${s.source}`).join("；")}。{!STATIC && "AI 寫的不算；"}每天完成所有任務另外加總等級經驗值。
          </p>
        </div>
      )}
    </section>
  )
}
