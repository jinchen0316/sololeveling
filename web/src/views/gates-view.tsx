import { useState } from "react"
import { SwordIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Bar, Gold, Monster, Rank, Win } from "@/components/world-ui"
import type { Gate } from "@/lib/api"
import { MAP_ENABLED } from "@/lib/features"
import { cn } from "@/lib/utils"
import { useWorld } from "@/lib/world"
import { WorldMap } from "@/components/world-map"

const RANKS = ["E", "D", "C", "B", "A", "S"]

function daysLeft(deadline: string) {
  const ms = new Date(`${deadline}T23:59:59`).getTime() - Date.now()
  return Math.max(0, Math.ceil(ms / 86_400_000))
}

function OpenGate({ g, onAbandon }: { g: Gate; onAbandon: () => void }) {
  const hp = Math.max(0, g.target - g.progress)
  return (
    <div className="flex gap-4 border border-[rgb(255_110_120/0.35)] bg-[rgb(255_110_120/0.05)] p-4">
      <Monster seed={g.tid + g.id} rank={g.rank} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Rank r={g.rank} />
          <span className="text-[16px] font-semibold">{g.monster}</span>
          <span className="flex-1" />
          <span className="font-mono text-[12px] text-[rgb(255_200_150)]">剩 {daysLeft(g.deadline)} 天</span>
        </div>
        {g.lore && <p className="mt-1 text-[12.5px] text-[rgb(219_232_255/0.55)]">{g.lore}</p>}
        <div className="mt-3 flex items-baseline justify-between font-mono text-[12px]">
          <span className="sys-label !text-[rgb(255_150_150)]">hp</span>
          <span className="tabular-nums">{hp.toLocaleString()} / {g.target.toLocaleString()}</span>
        </div>
        <Bar pct={(hp / g.target) * 100} tone="hp" />
        <p className="mt-2 text-[12.5px] text-[rgb(219_232_255/0.7)]">
          攻擊方式：<span className="text-white">{g.label}</span>（每 1 {g.unit} 造成 1 點傷害）· 已造成 {g.progress.toLocaleString()} 傷害
        </p>
        <div className="mt-2 flex items-center gap-3 text-[12px] text-[rgb(219_232_255/0.6)]">
          <span>擊破獎勵 +{g.reward_xp} EXP · <Gold value={g.reward_gold} /></span>
          <span className="flex-1" />
          <button type="button" onClick={onAbandon} className="hover:text-white">撤退</button>
        </div>
      </div>
    </div>
  )
}

type Custom = { monster: string; metric: string; target: number; days: number; rank: string }

function CustomGate({ custom, setCustom, options, onOpen }: {
  custom: Custom
  setCustom: (c: Custom) => void
  options: { value: string; label: string; unit: string }[]
  onOpen: () => void
}) {
  const unit = options.find((m) => m.value === custom.metric)?.unit ?? ""
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 border border-[rgb(94_203_255/0.3)] bg-[rgb(94_203_255/0.04)] p-4 text-[12px] text-[rgb(219_232_255/0.6)] md:grid-cols-5">
      <label className="col-span-2">魔物名稱
        <input className="hud-input mt-1 w-full" placeholder="例如：論文魔王" value={custom.monster} onChange={(e) => setCustom({ ...custom, monster: e.target.value })} />
      </label>
      <label>攻擊方式
        <select className="hud-input mt-1 w-full" value={custom.metric} onChange={(e) => setCustom({ ...custom, metric: e.target.value })}>
          {options.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </label>
      <label>HP（{unit}）
        <input type="number" className="hud-input mt-1 w-full" value={custom.target} onChange={(e) => setCustom({ ...custom, target: Number(e.target.value) })} />
      </label>
      <label>期限（天）
        <input type="number" className="hud-input mt-1 w-full" value={custom.days} onChange={(e) => setCustom({ ...custom, days: Number(e.target.value) })} />
      </label>
      <label>等級
        <select className="hud-input mt-1 w-full" value={custom.rank} onChange={(e) => setCustom({ ...custom, rank: e.target.value })}>
          {RANKS.map((r) => <option key={r} value={r}>{r} 級</option>)}
        </select>
      </label>
      <div className="col-span-2 flex items-end justify-end md:col-span-4">
        <Button size="sm" onClick={onOpen}>開啟傳送門</Button>
      </div>
    </div>
  )
}

export function GatesView() {
  const { w, act } = useWorld()
  const [custom, setCustom] = useState({ monster: "", metric: "focus", target: 300, days: 7, rank: "D" })
  const [making, setMaking] = useState(false)
  if (!w) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const open = w.gates.filter((g) => g.status === "open")
  const done = w.gates.filter((g) => g.status !== "open").slice().reverse()

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        {MAP_ENABLED && <WorldMap w={w} act={act} />}

        <Win code="ACTIVE GATES" title={`進行中的傳送門（${open.length}）`} tone="danger">
          {open.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {open.map((g) => (
                <OpenGate key={g.id} g={g} onAbandon={() => confirm(`從「${g.monster}」撤退？不會有獎勵。`) && act("abandon", { id: g.id }, `撤退：${g.monster}`)} />
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-[rgb(219_232_255/0.5)]">目前沒有開啟的傳送門。從下面挑一個進入。</p>
          )}
        </Win>

        <Win
          code="GATE DETECTED"
          title="偵測到的傳送門"
          aside={<button type="button" onClick={() => setMaking((v) => !v)} className="hud-slot px-3 py-1 text-[12.5px]">{making ? "收起" : "＋ 自訂傳送門"}</button>}
        >
          <p className="mb-3 text-[12.5px] text-[rgb(219_232_255/0.55)]">魔物是你想打敗的壞習慣或目標：在期限內用對應的行動把 HP 打到 0，就能拿到經驗值和金幣。</p>
          {making && <CustomGate custom={custom} setCustom={setCustom} options={w.metric_options} onOpen={() => { act("gate", { custom }, `進入傳送門：${custom.monster || "未知的魔物"}`); setMaking(false) }} />}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {w.gate_templates
              .slice()
              .sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank))
              .map((t) => {
                const active = open.some((g) => g.tid === t.tid)
                return (
                  <div key={t.tid} className={cn("flex flex-col gap-2 border border-[rgb(94_203_255/0.25)] p-4", active && "opacity-50")}>
                    <div className="flex items-center gap-3">
                      <Monster seed={t.tid} rank={t.rank} />
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-[15px] font-semibold"><Rank r={t.rank} />{t.monster}</p>
                        <p className="mt-1 text-[12px] text-[rgb(219_232_255/0.55)]">{t.lore}</p>
                      </div>
                    </div>
                    <p className="text-[12.5px] text-[rgb(219_232_255/0.75)]">
                      {t.days} 天內 {t.label} {t.target.toLocaleString()} {t.unit}
                    </p>
                    <div className="mt-auto flex items-center justify-between">
                      <span className="text-[12px] text-[rgb(219_232_255/0.6)]">+{t.reward_xp} EXP · <Gold value={t.reward_gold} /></span>
                      <Button size="xs" onClick={() => act("gate", { tid: t.tid }, `進入傳送門：${t.monster}`)} disabled={active}>
                        <SwordIcon />
                        {active ? "戰鬥中" : "進入"}
                      </Button>
                    </div>
                  </div>
                )
              })}
          </div>
        </Win>

        <Win code="BATTLE LOG" title="戰鬥紀錄">
          {done.length ? (
            <ul className="space-y-2">
              {done.slice(0, 12).map((g) => (
                <li key={g.id} className="flex items-center gap-3 text-[13px]">
                  <Rank r={g.rank} />
                  <span className="min-w-0 flex-1 truncate">{g.monster}</span>
                  <span className={cn("text-[12px]", g.status === "cleared" ? "text-[rgb(140_230_180)]" : "text-[rgb(219_232_255/0.45)]")}>
                    {g.status === "cleared" ? `擊破 +${g.reward_xp} EXP` : g.status === "failed" ? "逾時關閉" : "撤退"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-[rgb(219_232_255/0.5)]">還沒有戰鬥紀錄。</p>
          )}
        </Win>
      </div>
    </div>
  )
}
