import { useCallback, useEffect, useState } from "react"
import { NotePencilIcon, SparkleIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { BodyHologram, MUSCLE_INFO, statusLine } from "@/components/body-hologram"
import { RestTimerPanel } from "@/components/rest-timer"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type Vit, type VitProfile } from "@/lib/api"
import { STATIC } from "@/lib/features"
import { openQuickLog } from "@/lib/quick-log"
import { cn } from "@/lib/utils"

const STATUS_LABEL = { recovering: "恢復中", ready: "可以練", fresh: "久未訓練" } as const

function Panel({ code, title, children, className, aside }: { code: string; title: string; children: React.ReactNode; className?: string; aside?: React.ReactNode }) {
  return (
    <section className={cn("sys-window p-5", className)}>
      <span className="sys-corner tl" />
      <span className="sys-corner br" />
      <div className="mb-4 flex items-center gap-2">
        <span className="hud-diamond" aria-hidden />
        <span className="sys-label sys-glow-text">{code}</span>
        <span className="text-[13px] text-[rgb(219_232_255/0.75)]">{title}</span>
        <span className="flex-1" />
        {aside}
      </div>
      {children}
    </section>
  )
}

function Meter({ label, value, target, unit, max }: { label: string; value: number; target: number; unit: string; max?: boolean }) {
  const pct = target ? Math.min(100, (value / target) * 100) : 0
  const over = max ? value > target : value > target * 1.15
  return (
    <div>
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-[rgb(219_232_255/0.8)]">{label}</span>
        <span className="font-mono text-[12px] tabular-nums">
          <span className={cn(over ? "text-[rgb(255_170_90)]" : "sys-glow-text")}>{value.toLocaleString()}</span>
          <span className="text-[rgb(219_232_255/0.45)]"> / {target.toLocaleString()} {unit}{max ? " 上限" : ""}</span>
        </span>
      </div>
      <div className={cn("vit-meter mt-1.5", over && "over")}>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function Spark({ points, unit }: { points: { day: string; v: number }[]; unit: string }) {
  if (points.length < 2) return <p className="text-[12.5px] text-[rgb(219_232_255/0.45)]">記錄兩天以上就會顯示趨勢。</p>
  const vs = points.map((p) => p.v)
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1
  const xy = points.map((p, i) => [(i / (points.length - 1)) * 280 + 10, 70 - ((p.v - lo) / span) * 55] as const)
  return (
    <svg viewBox="0 0 300 80" className="h-20 w-full" role="img" aria-label="趨勢">
      <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="rgb(94 203 255)" strokeWidth="1.5"
        style={{ filter: "drop-shadow(0 0 4px rgb(94 203 255))" }} />
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.5" fill="rgb(94 203 255)">
          <title>{`${points[i].day}：${points[i].v} ${unit}`}</title>
        </circle>
      ))}
    </svg>
  )
}

function ProfileForm({ d, onSaved }: { d: Vit; onSaved: () => void }) {
  const [p, setP] = useState<VitProfile>(d.profile)
  const field = "h-8 w-full border border-[rgb(94_203_255/0.35)] bg-[rgb(94_203_255/0.05)] px-2 font-mono text-[13px] focus:outline-none"
  const save = async () => {
    try {
      await api.saveVitProfile(p)
      toast.success("已更新身體資料")
      onSaved()
    } catch (e) {
      toast.error("無法儲存", { description: (e as Error).message })
    }
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <label className="text-[12px] text-[rgb(219_232_255/0.6)]">
        性別
        <select className={cn(field, "mt-1")} value={p.sex} onChange={(e) => setP({ ...p, sex: e.target.value as VitProfile["sex"] })}>
          <option value="male">男</option>
          <option value="female">女</option>
        </select>
      </label>
      {([["age", "年齡", "歲"], ["height", "身高", "cm"], ["weight", "體重", "kg"]] as const).map(([k, label, unit]) => (
        <label key={k} className="text-[12px] text-[rgb(219_232_255/0.6)]">
          {label}（{unit}）
          <input type="number" className={cn(field, "mt-1")} value={p[k]} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} />
        </label>
      ))}
      <label className="col-span-2 text-[12px] text-[rgb(219_232_255/0.6)] sm:col-span-1">
        活動量
        <select className={cn(field, "mt-1")} value={p.activity} onChange={(e) => setP({ ...p, activity: Number(e.target.value) })}>
          {d.activity_levels.map((a) => (
            <option key={a.value} value={a.value}>{a.label}</option>
          ))}
        </select>
      </label>
      <label className="text-[12px] text-[rgb(219_232_255/0.6)]">
        目標
        <select className={cn(field, "mt-1")} value={p.goal} onChange={(e) => setP({ ...p, goal: e.target.value as VitProfile["goal"] })}>
          {d.goals.map((g) => (
            <option key={g.value} value={g.value}>{g.label}</option>
          ))}
        </select>
      </label>
      <div className="col-span-full flex justify-end">
        <Button size="sm" onClick={save}>儲存</Button>
      </div>
    </div>
  )
}

const FOOD_FIELDS = [["kcal", "熱量 kcal"], ["protein", "蛋白質 g"], ["carbs", "碳水 g"], ["fat", "脂肪 g"], ["fiber", "纖維 g"], ["sodium", "鈉 mg"]] as const

/** Web version: the user types a food line's numbers (from the label or an app); the same line is remembered next time. */
function FoodForm({ food, onSaved, onClose }: { food: Vit["food"][number]; onSaved: (v: Vit) => void; onClose: () => void }) {
  const [n, setN] = useState<Record<string, string>>(() => Object.fromEntries(FOOD_FIELDS.map(([k]) => [k, food[k] ? String(food[k]) : ""])))
  const save = async () => {
    try {
      onSaved(await api.setFood(food.line, Object.fromEntries(FOOD_FIELDS.map(([k]) => [k, Number(n[k]) || 0]))))
      onClose()
    } catch (e) {
      toast.error("無法儲存", { description: (e as Error).message })
    }
  }
  return (
    <form className="my-2 grid grid-cols-3 gap-2 border border-[rgb(94_203_255/0.25)] p-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
      {FOOD_FIELDS.map(([k, label]) => (
        <label key={k} className="text-[11.5px] text-[rgb(219_232_255/0.6)]">
          {label}
          <input type="number" min={0} step="any" inputMode="decimal" className="hud-input mt-1 w-full" value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} />
        </label>
      ))}
      <div className="col-span-full flex justify-end gap-2">
        <Button type="button" size="xs" variant="ghost" onClick={onClose}>取消</Button>
        <Button type="submit" size="xs">儲存</Button>
      </div>
    </form>
  )
}

export function VitView({ vaultName, busy }: { vaultName: string; busy: boolean }) {
  const [d, setD] = useState<Vit | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [pinned, setPinned] = useState(false)
  const [estimating, setEstimating] = useState(false)
  const [editProfile, setEditProfile] = useState(false)
  const [editFood, setEditFood] = useState<number | null>(null)

  const load = useCallback(() => api.vit().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
    window.addEventListener("focus", load) // pick up what was just logged in Obsidian
    return () => window.removeEventListener("focus", load)
  }, [load])

  const openLog = () => STATIC ? openQuickLog("運動") : api.vitLog().then((r) => (window.location.href = obsidianUrl(vaultName, r.path)))
  const estimate = async () => {
    setEstimating(true)
    try {
      setD(await api.vitFood())
    } catch (e) {
      toast.error("估算失敗", { description: (e as Error).message })
    } finally {
      setEstimating(false)
    }
  }

  const info = sel ? MUSCLE_INFO[sel] : null
  const selMuscle = info?.group ? d?.muscles.find((m) => m.id === info.group) ?? null : null
  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const t = d.targets
  const weekMax = Math.max(30, ...d.week.map((w) => w.minutes))
  const counts = { recovering: 0, ready: 0, fresh: 0 }
  d.muscles.forEach((m) => counts[m.status]++)

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* body */}
          <Panel
            code="BODY SCAN"
            title="肌群狀態（近 7 天）"
            aside={
              <Button size="xs" variant="outline" onClick={openLog} title={STATIC ? "記錄運動、飲食、體重、睡眠" : "在今天的每日筆記寫「- 運動：深蹲 5x5、跑步 30 分」「- 飲食：…」「- 體重：72.5」「- 睡眠：7.5 小時」"}>
                <NotePencilIcon />
                記錄今天
              </Button>
            }
          >
            <div className="relative overflow-hidden">
              <span className="hud-scanline" aria-hidden />
              <BodyHologram muscles={d.muscles} onSelect={(slug, isPinned) => { setSel(slug); setPinned(isPinned) }} />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[rgb(219_232_255/0.65)]">
              <span><i className="mr-1.5 inline-block size-2.5 bg-[rgb(255_150_80)] align-middle" />恢復中 {counts.recovering}</span>
              <span><i className="mr-1.5 inline-block size-2.5 bg-[rgb(94_203_255)] align-middle" />可以練 {counts.ready}</span>
              <span><i className="mr-1.5 inline-block size-2.5 bg-[rgb(70_95_125)] align-middle" />久未訓練 {counts.fresh}</span>
              <span className="ml-auto text-[rgb(219_232_255/0.45)]">滑過肌群看名稱，點一下固定說明</span>
            </div>
          </Panel>

          {/* detail of the hovered / pinned muscle, otherwise today's suggestion */}
          {info ? (
            <Panel code="MUSCLE" title={info.en} aside={pinned && <button type="button" className="sys-label hover:text-white" onClick={() => { setSel(null); setPinned(false) }}>unpin</button>}>
              <p className="sys-glow-text text-[22px] font-semibold">{info.name}</p>
              {selMuscle ? (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px]">
                  <span className={cn("border px-1.5", selMuscle.status === "recovering" ? "border-[rgb(255_150_80/0.7)] text-[rgb(255_170_110)]" : selMuscle.status === "ready" ? "border-[rgb(94_203_255/0.7)] text-[rgb(94_203_255)]" : "border-[rgb(219_232_255/0.3)] text-[rgb(219_232_255/0.6)]")}>
                    {STATUS_LABEL[selMuscle.status]}
                  </span>
                  <span className="text-[rgb(219_232_255/0.6)]">{statusLine(selMuscle).split(" · ").slice(1).join(" · ")}</span>
                </p>
              ) : (
                <p className="mt-1 text-[12px] text-[rgb(219_232_255/0.45)]">輔助肌群，不列入訓練統計</p>
              )}
              <p className="sys-label mt-4 mb-1">function</p>
              <p className="text-[13.5px] leading-relaxed text-[rgb(219_232_255/0.85)]">{info.does}</p>
              <p className="sys-label mt-4 mb-1.5">how to train</p>
              <ul className="space-y-1.5">
                {info.train.map((x) => (
                  <li key={x} className="flex gap-2 text-[13.5px]"><span className="mt-[7px] size-1.5 shrink-0 rotate-45 bg-[rgb(94_203_255)]" />{x}</li>
                ))}
              </ul>
              <p className="mt-4 border-l-2 border-[rgb(255_210_120/0.7)] pl-3 text-[12.5px] leading-relaxed text-[rgb(255_225_170/0.9)]">{info.tip}</p>
            </Panel>
          ) : (
            <Panel code="NEXT QUEST" title="今天練什麼">
              {d.suggestion.length ? (
                <ul className="space-y-3">
                  {d.suggestion.map((s, i) => (
                    <li key={s.session} className="flex gap-3">
                      <span className={cn("sys-check mt-0.5", i === 0 && "on")}>{i + 1}</span>
                      <div>
                        <p className="text-[15px]">
                          <span className="sys-glow-text font-semibold">{s.session}</span>
                          <span className="ml-2 text-[13px] text-[rgb(219_232_255/0.7)]">{s.muscles.join("、")}</span>
                        </p>
                        <p className="mt-0.5 text-[12px] text-[rgb(219_232_255/0.5)]">{s.why}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-[rgb(219_232_255/0.6)]">主要肌群都在恢復中，今天適合休息、伸展或輕鬆的有氧。</p>
              )}
              <p className="mt-5 border-t border-[rgb(94_203_255/0.2)] pt-3 text-[12.5px] leading-relaxed text-[rgb(219_232_255/0.5)]">
                把滑鼠移到左邊的肌群，會顯示它的作用和怎麼練。
              </p>
            </Panel>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          {/* nutrition */}
          <Panel
            code="NUTRITION"
            title={`今日營養 · 目標：${t.goal}`}
            aside={
              STATIC ? (
                <Button size="xs" variant="outline" onClick={() => openQuickLog("飲食")}><NotePencilIcon />記錄飲食</Button>
              ) : d.pending_food > 0 && (
                <Button size="xs" variant="outline" onClick={estimate} disabled={estimating || busy}>
                  <SparkleIcon />
                  {estimating ? "估算中…" : `估算 ${d.pending_food} 筆`}
                </Button>
              )
            }
          >
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <Meter label="熱量" value={d.intake.kcal} target={t.kcal} unit="kcal" />
              <Meter label="蛋白質" value={d.intake.protein} target={t.protein} unit="g" />
              <Meter label="碳水" value={d.intake.carbs} target={t.carbs} unit="g" />
              <Meter label="脂肪" value={d.intake.fat} target={t.fat} unit="g" />
              <Meter label="纖維" value={d.intake.fiber} target={t.fiber} unit="g" />
              <Meter label="鈉" value={d.intake.sodium} target={t.sodium_max} unit="mg" max />
            </div>
            <p className="mt-3 text-[12.5px] text-[rgb(219_232_255/0.6)]">
              水：今天建議 <span className="sys-glow-text font-mono">{(t.water / 1000).toFixed(1)} L</span>（含運動補充）。基礎代謝 {t.bmr.toLocaleString()} kcal，每日消耗約 {t.tdee.toLocaleString()} kcal。
            </p>
            <div className="mt-4 border-t border-[rgb(94_203_255/0.2)] pt-3">
              {d.food.length ? (
                <ul className="space-y-1.5">
                  {d.food.map((f, i) => (
                    <li key={`${i}-${f.line}`} className="text-[13px]" title={f.note}><div className="flex items-baseline gap-3">
                      <span className="min-w-0 flex-1">{f.line}</span>
                      {f.estimated ? (
                        <span className="shrink-0 font-mono text-[12px] text-[rgb(219_232_255/0.65)] tabular-nums">
                          {Math.round(f.kcal ?? 0)} kcal · P {Math.round(f.protein ?? 0)}g
                        </span>
                      ) : (
                        <span className="shrink-0 text-[12px] text-[rgb(219_232_255/0.4)]">{STATIC ? "未填" : "待估算"}</span>
                      )}
                      {STATIC && <button type="button" className="shrink-0 text-[12px] text-[rgb(94_203_255)] hover:underline" onClick={() => setEditFood(editFood === i ? null : i)}>{f.estimated ? "修改" : "填營養"}</button>}
                      </div>
                      {STATIC && editFood === i && <FoodForm food={f} onSaved={setD} onClose={() => setEditFood(null)} />}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12.5px] text-[rgb(219_232_255/0.45)]">{STATIC ? "今天還沒有飲食紀錄。按「記錄飲食」寫一筆，再填上營養數字。" : "今天還沒有飲食紀錄。寫「- 飲食：午餐 雞腿便當」，再按估算。"}</p>
              )}
              <p className="mt-3 text-[11.5px] text-[rgb(219_232_255/0.35)]">{STATIC ? "營養數字由你自己填，同樣的餐點下次會自動帶入。" : "營養數字是 AI 依常見份量估算，"}目標依一般建議計算，僅供參考，不是醫療建議。</p>
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel code="REST TIMER" title="組間休息">
              <RestTimerPanel />
            </Panel>
            <Panel code="TRAINING LOG" title="本週運動">
              <div className="flex h-24 items-end gap-2">
                {d.week.map((w) => (
                  <div key={w.day} className="flex flex-1 flex-col items-center gap-1" title={`${w.day}：${w.minutes} 分`}>
                    <span className="font-mono text-[10.5px] text-[rgb(219_232_255/0.55)] tabular-nums">{w.minutes || ""}</span>
                    <span
                      className={cn("w-full", w.minutes >= 30 ? "bg-[rgb(94_203_255)] shadow-[0_0_8px_rgb(94_203_255)]" : "bg-[rgb(94_203_255/0.25)]")}
                      style={{ height: `${Math.max(3, (w.minutes / weekMax) * 64)}px` }}
                    />
                    <span className="sys-label text-[9px]">{"日一二三四五六"[new Date(`${w.day}T00:00`).getDay()]}</span>
                  </div>
                ))}
              </div>
              {d.sessions.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-[rgb(94_203_255/0.2)] pt-3">
                  {d.sessions.slice(0, 5).map((s) => (
                    <li key={s.day} className="flex gap-3 text-[13px]">
                      <span className="w-12 shrink-0 font-mono text-[12px] text-[rgb(219_232_255/0.5)]">{s.day.slice(5).replace("-", "/")}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {s.items.map((e) => e.text).join("、")}
                        {s.items.some((e) => !e.match) && <span className="ml-1 text-[11px] text-[rgb(255_170_90)]" title="有動作不在對照表裡，不會算到肌群">＊</span>}
                      </span>
                      <span className="font-mono text-[12px] text-[rgb(219_232_255/0.6)]">{s.minutes} 分</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel code="BODY" title="體重與睡眠">
              <p className="sys-label mb-1">weight</p>
              <p className="mb-1 text-[13px]">
                <span className="sys-glow-text font-mono text-[20px]">{d.weight_now}</span>
                <span className="ml-1 text-[rgb(219_232_255/0.55)]">kg</span>
              </p>
              <Spark points={d.weights.map((w) => ({ day: w.day, v: w.kg }))} unit="kg" />
              <p className="sys-label mt-3 mb-1">sleep</p>
              <Spark points={d.sleep.filter((s) => s.hours).map((s) => ({ day: s.day, v: s.hours! }))} unit="小時" />
            </Panel>

            <Panel
              code="PROFILE"
              title="身體資料"
              aside={
                <button type="button" className="sys-label hover:text-white" onClick={() => setEditProfile((v) => !v)}>
                  {editProfile ? "close" : "edit"}
                </button>
              }
            >
              {editProfile || !d.profile.saved ? (
                <>
                  {!d.profile.saved && <p className="mb-3 text-[12.5px] text-[rgb(255_200_97)]">先填身體資料，營養目標才會準確（目前用預設值）。</p>}
                  <ProfileForm d={d} onSaved={() => { setEditProfile(false); load() }} />
                </>
              ) : (
                <p className="font-mono text-[13px] text-[rgb(219_232_255/0.8)]">
                  {d.profile.sex === "male" ? "男" : "女"} · {d.profile.age} 歲 · {d.profile.height} cm · {d.weight_now} kg · {t.goal}
                </p>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </div>
  )
}
