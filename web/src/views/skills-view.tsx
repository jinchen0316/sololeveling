import { LockSimpleIcon } from "@phosphor-icons/react"
import { Skeleton } from "@/components/ui/skeleton"
import { Bar, Win } from "@/components/world-ui"
import { cn } from "@/lib/utils"
import { useWorld } from "@/lib/world"

export function SkillsView() {
  const { w, act } = useWorld()
  if (!w) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const points = Object.fromEntries(w.stats.map((s) => [s.name, s.points]))
  // Recommend the job whose two stats are highest right now.
  const rec = w.jobs.slice().sort((a, b) => b.stats.reduce((t, s) => t + points[s], 0) - a.stats.reduce((t, s) => t + points[s], 0))[0]
  const byStat = w.stats.map((s) => ({ stat: s, skills: w.skills.filter((k) => k.stat === s.name) })).filter((x) => x.skills.length)
  const learned = w.skills.filter((s) => s.learned).length

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <Win code="JOB" title="職業">
          {w.job ? (
            <div>
              <p className="text-[13px] text-[rgb(219_232_255/0.6)]">目前職業</p>
              <p className="sys-glow-text mt-1 text-[24px] font-semibold">{w.job.name}</p>
              <p className="mt-1 text-[13px] text-[rgb(219_232_255/0.75)]">{w.job.desc}</p>
              <p className="mt-2 text-[12.5px] text-[rgb(219_232_255/0.6)]">
                職業加成：{w.job.stats.join("、")} 經驗 +{Math.round(w.job_rule.bonus * 100)}%。二轉在 Lv.30 開放。
              </p>
            </div>
          ) : (
            <>
              <p className="mb-3 text-[13px] text-[rgb(219_232_255/0.7)]">
                {w.can_change_job ? (
                  <span className="sys-glow-text">轉職任務完成，可以選擇職業了。選了就不能改（二轉時可以再選）。</span>
                ) : (
                  <>轉職條件：Lv.{w.job_rule.level}（目前 Lv.{w.level}）且連續完成每日任務 {w.job_rule.streak} 天（最佳 {w.best_streak} 天）。轉職後，職業的兩項屬性經驗 +{Math.round(w.job_rule.bonus * 100)}%。</>
                )}
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {w.jobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    disabled={!w.can_change_job}
                    onClick={() => confirm(`轉職為「${j.name}」？`) && act("job", { id: j.id }, `轉職成功：${j.name}`)}
                    className={cn("job-card p-4 text-left disabled:cursor-default", j.id === rec.id && "rec")}
                  >
                    <p className="flex items-center gap-2 text-[16px] font-semibold">
                      {!w.can_change_job && <LockSimpleIcon className="size-4 opacity-60" />}
                      {j.name}
                      {j.id === rec.id && <span className="sys-label !text-[rgb(255_210_120)]">recommended</span>}
                    </p>
                    <p className="mt-1 text-[12.5px] text-[rgb(219_232_255/0.65)]">{j.desc}</p>
                    <p className="mt-2 font-mono text-[11.5px] text-[rgb(219_232_255/0.55)]">{j.stats.map((s) => `${s} ${points[s]}`).join(" · ")}</p>
                  </button>
                ))}
              </div>
            </>
          )}
        </Win>

        <Win code="SKILLS" title={`被動技能（${learned} / ${w.skills.length}）`}>
          <p className="mb-4 text-[12.5px] text-[rgb(219_232_255/0.6)]">屬性點數（含分配的能力點）達到門檻就會自動習得。能力點在「狀態」分配。</p>
          <div className="grid gap-4 md:grid-cols-2">
            {byStat.map(({ stat, skills }) => (
              <div key={stat.name}>
                <p className="sys-label mb-2">{stat.code} · {stat.name} {stat.points}</p>
                <ul className="space-y-2">
                  {skills.map((k) => (
                    <li key={k.id} className={cn("skill-node p-3", k.learned && "on")}>
                      <div className="flex items-baseline gap-2">
                        <span className={cn("text-[14.5px] font-semibold", !k.learned && "text-[rgb(219_232_255/0.55)]")}>{k.name}</span>
                        <span className="text-[12px] text-[rgb(219_232_255/0.65)]">{k.desc}</span>
                        <span className="flex-1" />
                        <span className="font-mono text-[11.5px] text-[rgb(219_232_255/0.5)]">{k.learned ? `習得 ${k.learned.slice(5)}` : `${k.current} / ${k.need}`}</span>
                      </div>
                      {!k.learned && <div className="mt-2"><Bar pct={(k.current / k.need) * 100} /></div>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Win>
      </div>
    </div>
  )
}
