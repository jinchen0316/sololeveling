import { useCallback, useEffect, useState } from "react"
import { ArrowSquareOutIcon, PaperPlaneRightIcon, PencilSimpleIcon, PlusIcon, TreeStructureIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type AgentId, type AgentInfo, type Shadow, type ShadowMember, type ShadowMission, type SquadMember } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { href, navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

type Ask = (prompt: string, opts?: { google?: boolean; readonly?: boolean; agent?: AgentId; army?: boolean }) => void
const RANK_ORDER = ["E", "D", "C", "B", "A", "S"]

/** An original abstract crest: a hooded flame with two eyes. */
function Emblem({ seed }: { seed: number }) {
  const hue = seed % 2 ? "rgb(200 170 255)" : "rgb(170 130 255)"
  return (
    <svg viewBox="0 0 64 72" className="shadow-emblem h-16 w-14 shrink-0" aria-hidden>
      <path d="M32 3 C46 16 58 26 56 44 C54 60 44 69 32 69 C20 69 10 60 8 44 C6 26 18 16 32 3 Z" fill="rgb(20 10 44)" stroke={hue} strokeWidth="1.6" />
      <path d="M32 14 C41 24 47 31 46 43 C45 54 39 60 32 60 C25 60 19 54 18 43 C17 31 23 24 32 14 Z" fill={hue} opacity="0.12" />
      <ellipse className="eye" cx="25" cy="40" rx="4" ry="2.2" fill="#fff" />
      <ellipse className="eye" cx="39" cy="40" rx="4" ry="2.2" fill="#fff" />
      <path d="M20 54 L32 50 L44 54" fill="none" stroke={hue} strokeWidth="1.2" opacity="0.6" />
    </svg>
  )
}

function Win({ title, code, children, className }: { title: string; code: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("sys-window sys-shadow p-5", className)}>
      <span className="sys-corner tl" />
      <span className="sys-corner br" />
      <div className="mb-4 flex items-center gap-2">
        <span className="hud-diamond !bg-[rgb(170_130_255)] !shadow-[0_0_10px_rgb(170_130_255)]" aria-hidden />
        <span className="sys-label sys-glow-text">{code}</span>
        <span className="text-[13px] text-[rgb(225_215_255/0.75)]">{title}</span>
      </div>
      {children}
    </section>
  )
}

function Card({ s, i, info, onRenamed }: { s: ShadowMember; i: number; info?: AgentInfo; onRenamed: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(s.name)
  const pct = Math.min(100, Math.round(((s.xp - s.level_floor) / Math.max(1, s.level_next - s.level_floor)) * 100))
  const ready = info ? info.installed && info.ready : null
  const save = async () => {
    setEditing(false)
    if (name.trim() && name !== s.name) {
      await api.renameShadow(s.id, name).catch((e: Error) => toast.error("無法改名", { description: e.message }))
      onRenamed()
    }
  }
  return (
    <section className="sys-window sys-shadow p-5">
      <span className="sys-corner tl" />
      <span className="sys-corner tr" />
      <span className="sys-corner bl" />
      <span className="sys-corner br" />
      <div className="flex gap-4">
        <Emblem seed={i} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {editing ? (
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={save}
                onKeyDown={(e) => e.key === "Enter" && save()}
                className="w-32 border-b border-[rgb(170_130_255/0.6)] bg-transparent text-[18px] font-semibold focus:outline-none"
                maxLength={16}
              />
            ) : (
              <button type="button" onClick={() => setEditing(true)} className="group flex items-center gap-1.5" title="改名">
                <span className="sys-glow-text text-[19px] font-semibold">{s.name}</span>
                <PencilSimpleIcon className="size-3.5 opacity-0 transition-opacity group-hover:opacity-60" />
              </button>
            )}
            <span className="flex-1" />
            <span className={cn("shadow-rank text-[13px]", s.rank)}>{s.rank}</span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[rgb(225_215_255/0.65)]">
            <span className="sys-label mr-2">{s.cls}</span>
            {s.engine}
            <span className="mx-1.5 opacity-40">·</span>
            {ready === null ? "" : ready ? <span className="text-[rgb(140_230_180)]">待命</span> : <span className="text-[rgb(255_170_90)]">未就緒</span>}
          </p>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="sys-label">lv</span>
            <span className="sys-glow-text font-mono text-[22px] leading-none font-semibold">{s.level}</span>
            <span className="ml-auto font-mono text-[11px] text-[rgb(225_215_255/0.5)] tabular-nums">EXP {s.xp - s.level_floor} / {s.level_next - s.level_floor}</span>
          </div>
          <div className="sys-bar mt-2"><i style={{ width: `${pct}%` }} /></div>
        </div>
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-[rgb(225_215_255/0.8)]">{s.role}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {s.skills.map((k) => (
          <span key={k} className="sys-badge px-2 py-0.5 text-[11.5px]">{k}</span>
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-[rgb(170_130_255/0.2)] pt-3 text-center">
        <div><dt className="sys-label text-[9px]">missions</dt><dd className="font-mono text-[16px]">{s.missions}</dd></div>
        <div><dt className="sys-label text-[9px]">success</dt><dd className="font-mono text-[16px]">{s.success === null ? "—" : `${s.success}%`}</dd></div>
        <div><dt className="sys-label text-[9px]">background</dt><dd className="font-mono text-[16px]">{s.work.reduce((a, w) => a + w.count, 0)}</dd></div>
      </dl>
      {s.work.length > 0 && (
        <p className="mt-2 text-[11.5px] text-[rgb(225_215_255/0.5)]">{s.work.map((w) => `${w.label} ${w.count}`).join(" · ")}</p>
      )}
    </section>
  )
}

function MemberCard({ m, i, vaultName, onRenamed }: { m: SquadMember; i: number; vaultName: string; onRenamed: () => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(m.name)
  const pct = Math.min(100, Math.round(((m.xp - m.level_floor) / Math.max(1, m.level_next - m.level_floor)) * 100))
  const save = async () => {
    setEditing(false)
    if (name.trim() && name !== m.name) {
      await api.renameShadow(m.id, name).catch((e: Error) => toast.error("無法改名", { description: e.message }))
      onRenamed()
    }
  }
  return (
    <section className="sys-window sys-shadow flex flex-col p-4">
      <span className="sys-corner tl" />
      <span className="sys-corner br" />
      <div className="flex gap-3">
        <Emblem seed={i + 2} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {editing ? (
              <input
                autoFocus
                value={name}
                maxLength={16}
                onChange={(e) => setName(e.target.value)}
                onBlur={save}
                onKeyDown={(e) => e.key === "Enter" && save()}
                className="w-24 border-b border-[rgb(170_130_255/0.6)] bg-transparent text-[16px] font-semibold focus:outline-none"
              />
            ) : (
              <button type="button" onClick={() => setEditing(true)} className="group flex items-center gap-1" title="改名">
                <span className="sys-glow-text text-[16px] font-semibold">{m.name}</span>
                <PencilSimpleIcon className="size-3 opacity-0 transition-opacity group-hover:opacity-60" />
              </button>
            )}
            <span className="sys-label">{m.cls}</span>
            <span className="flex-1" />
            <span className={cn("shadow-rank text-[11px]", m.rank)}>{m.rank}</span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="sys-label text-[9px]">lv</span>
            <span className="font-mono text-[15px] font-semibold">{m.level}</span>
            <span className="ml-auto font-mono text-[10.5px] text-[rgb(225_215_255/0.5)]">任務 {m.missions} · 經驗 {m.lessons}</span>
          </div>
          <div className="sys-bar mt-1.5">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-[rgb(225_215_255/0.8)]">{m.role}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {m.skills.map((k) => (
          <span key={k} className="sys-badge px-1.5 py-0.5 text-[10.5px]">
            {k}
          </span>
        ))}
      </div>
      {m.recent_lessons.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11.5px] text-[rgb(225_215_255/0.55)]">
          {m.recent_lessons.map((l, j) => (
            <li key={j} className="truncate" title={l}>
              · {l}
            </li>
          ))}
        </ul>
      )}
      <a
        href={obsidianUrl(vaultName, m.note)}
        className="mt-auto inline-flex items-center gap-1 pt-3 text-[11.5px] text-[rgb(225_215_255/0.5)] hover:text-white"
      >
        <ArrowSquareOutIcon className="size-3" />
        成員檔（職責、必讀 skills、經驗）
      </a>
    </section>
  )
}

const TASK_MARK = "任務："

export function ShadowView({
  agents,
  busy,
  onAsk,
  vaultName,
}: {
  agents: Record<AgentId, AgentInfo> | null
  busy: boolean
  onAsk: Ask
  vaultName: string
}) {
  const [d, setD] = useState<Shadow | null>(null)
  const [order, setOrder] = useState("")
  const [mode, setMode] = useState<"army" | AgentId>("army")
  const load = useCallback(() => api.shadow().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])

  // Everything goes through the commander unless the user picks a direct line.
  const command = (task: string) => {
    if (!d) return
    onAsk(d.command_prompt.replace("{task}", task), { agent: "claude", army: true })
  }
  const send = () => {
    const t = order.trim()
    if (!t) return
    if (mode === "army") command(t)
    else onAsk(t, { agent: mode })
  }
  const dispatch = (m: ShadowMission) => {
    if (m.route === "discuss") return navigate({ view: "discuss" })
    let prompt = m.prompt
    const open = prompt.indexOf("{")
    const close = prompt.indexOf("}", open)
    if (open >= 0 && close > open) {
      const v = window.prompt(`${m.title}：請輸入${prompt.slice(open + 1, close)}`)
      if (!v?.trim()) return
      prompt = prompt.slice(0, open) + v.trim() + prompt.slice(close + 1)
    }
    if (m.google) onAsk(prompt, { agent: "claude", readonly: m.readonly, google: true })
    else command(prompt)
  }
  const recruit = () => {
    const v = window.prompt("需要一位負責什麼的新成員？（例如：簡報設計、英文翻譯、影片剪輯企劃）")
    if (v?.trim())
      command(`招募一位負責「${v.trim()}」的新成員：照軍團規則的成員範本建立成員檔，挑選最適合的必讀 skills，並說明他之後適合接哪些任務。這次不用派他做事。`)
  }
  // Commander runs start with the rules preamble; show only the user's task in the log.
  const short = (p: string) => (p.startsWith("你是影子軍團的統帥") && p.includes(TASK_MARK) ? p.slice(p.lastIndexOf(TASK_MARK) + TASK_MARK.length) : p)

  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  const missions = [...d.missions].sort((a, b) => RANK_ORDER.indexOf(a.rank) - RANK_ORDER.indexOf(b.rank))
  const commander = d.shadows[0]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <Win code="COMMAND" title="下達指令">
          <form
            className="flex flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="交給誰">
              <button
                type="button"
                role="radio"
                aria-checked={mode === "army"}
                onClick={() => setMode("army")}
                className={cn("hud-slot flex items-center gap-1.5 px-3 py-2 text-[13.5px]", mode === "army" && "on")}
              >
                <TreeStructureIcon className="size-4" />
                軍團
              </button>
              {d.shadows.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={mode === s.id}
                  onClick={() => setMode(s.id)}
                  className={cn("hud-slot px-3 py-2 text-[13.5px]", mode === s.id && "on")}
                  title={`直接和${s.name}對話，不派工`}
                >
                  {s.name}
                </button>
              ))}
            </div>
            <input
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              placeholder={mode === "army" ? "想完成什麼？例如：幫我做一張介紹第二大腦系統的海報" : "直接對話…"}
              className="hud-input h-10 min-w-0 flex-1 text-[14px]"
            />
            <Button type="submit" className="h-10" disabled={!order.trim() || busy}>
              <PaperPlaneRightIcon />
              下令
            </Button>
          </form>
          <p className="mt-2 text-[11.5px] leading-relaxed text-[rgb(225_215_255/0.5)]">
            「軍團」：{commander.name}會拆解任務、派給適合的成員（沒有合適的就招募新成員）、驗收品質，最後回報；成員的經驗會寫回成員檔，下次做得更好。選
            {commander.name}或白狼則是直接對話。
          </p>
        </Win>

        <div className="grid gap-4 lg:grid-cols-2">
          {d.shadows.map((s, i) => (
            <Card key={s.id} s={s} i={i} info={agents?.[s.id]} onRenamed={load} />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="sys-label">squad</span>
          <span className="h-px flex-1 bg-[rgb(170_130_255/0.3)]" />
          <span className="text-[12px] text-[rgb(225_215_255/0.55)]">{d.members.length} 位成員</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {d.members.map((m, i) => (
            <MemberCard key={m.id} m={m} i={i} vaultName={vaultName} onRenamed={load} />
          ))}
          <button
            type="button"
            onClick={recruit}
            disabled={busy}
            className="shadow-slot flex min-h-[200px] flex-col items-center justify-center gap-2 p-4 text-center hover:text-white"
          >
            <PlusIcon className="size-6" />
            <span className="text-[13.5px]">招募新成員</span>
            <span className="max-w-[15em] text-[11.5px] leading-relaxed opacity-80">說出需要的職能，統帥會建立成員檔並挑選必讀 skills</span>
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Win code="MISSION BOARD" title="任務板">
            <ul className="divide-y divide-[rgb(170_130_255/0.15)]">
              {missions.map((m) => (
                <li key={m.id} className="flex items-start gap-3 py-3">
                  <span className={cn("shadow-rank mt-0.5 shrink-0 text-[12px]", m.rank)}>{m.rank}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px]">
                      {m.title}
                      <span className="ml-2 font-mono text-[11.5px] text-[rgb(255_200_97)]">+{m.reward} EXP</span>
                    </p>
                    <p className="mt-0.5 text-[12.5px] text-[rgb(225_215_255/0.6)]">{m.desc}</p>
                  </div>
                  <Button size="xs" variant="outline" onClick={() => dispatch(m)} disabled={busy}>
                    {m.route === "discuss" ? "召開" : "派出"}
                  </Button>
                </li>
              ))}
            </ul>
          </Win>

          <Win code="REPORT" title="任務報告">
            {d.reports.length > 0 && (
              <ul className="mb-4 space-y-2">
                {d.reports.map((r) => (
                  <li key={r.path} className="flex gap-3 text-[13px]">
                    <a href={obsidianUrl(vaultName, r.path)} className="min-w-0 flex-1 truncate hover:underline">
                      {r.title}
                    </a>
                    <span className="shrink-0 text-[11.5px] text-[rgb(225_215_255/0.5)]">
                      {r.members.map((c) => d.members.find((m) => m.id === c)?.name ?? c).join("、")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="sys-label mb-2">comms</p>
            {d.log.length ? (
              <ul className="space-y-2">
                {d.log.map((x, i) => (
                  <li key={i} className="flex gap-3 text-[13px]">
                    <span
                      className={cn(
                        "mt-1.5 size-1.5 shrink-0 rounded-full",
                        x.status === "done" ? "bg-[rgb(140_230_180)]" : x.status === "error" ? "bg-[rgb(255_127_142)]" : "bg-[rgb(255_200_97)]",
                      )}
                    />
                    <a href={x.thread ? href({ view: "chat", thread: x.thread }) : undefined} className="min-w-0 flex-1 truncate hover:underline">
                      {short(x.prompt)}
                    </a>
                    <span className="shrink-0 text-[11.5px] text-[rgb(225_215_255/0.45)]">{x.at ? timeAgo(x.at) : ""}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12.5px] text-[rgb(225_215_255/0.5)]">還沒有通訊紀錄。</p>
            )}
          </Win>
        </div>
      </div>
    </div>
  )
}
