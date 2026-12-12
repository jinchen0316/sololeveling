import { memo, useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  ArrowSquareOutIcon,
  ArrowLeftIcon,
  ChatsCircleIcon,
  CheckIcon,
  FloppyDiskIcon,
  PlayIcon,
  PlusIcon,
  StopIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { AgentMark, SPEAKER_LABEL } from "@/components/agent-mark"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { api, obsidianUrl, type AgentId, type AgentInfo, type DiscussionMessage, type DiscussionSummary } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { renderMarkdown } from "@/lib/markdown"
import { href, navigate } from "@/lib/router"
import { useDiscussion, type LiveTurn } from "@/lib/useDiscussion"
import { cn } from "@/lib/utils"

const EXAMPLES = [
  "我應該用 PARA 還是 Zettelkasten 來組織這個知識庫？",
  "AI 會讓「做筆記」這件事變得不重要嗎？",
  "每天花 30 分鐘整理筆記，值得嗎？怎麼做最有效？",
]

const Prose = memo(function Prose({ text, streaming }: { text: string; streaming?: boolean }) {
  return <div className={cn("prose-agent", streaming && "is-streaming")} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
})

function RoundDivider({ round }: { round: number }) {
  return (
    <div className="flex items-center gap-3 py-1 text-[12px] text-ink-faint" role="separator">
      <span className="h-px flex-1 bg-line" />第 {round} 輪<span className="h-px flex-1 bg-line" />
    </div>
  )
}

function Message({ m }: { m: DiscussionMessage }) {
  if (m.speaker === "user") {
    return (
      <div className="rise-in flex justify-end">
        <div className="max-w-[85%]">
          <div className="mb-1 text-right text-[12px] text-ink-faint">你插話</div>
          <div className="rounded-lg bg-subtle px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">{m.text}</div>
        </div>
      </div>
    )
  }
  return (
    <div className="rise-in">
      <div className="mb-2 flex items-center gap-2 text-[13px]">
        <AgentMark speaker={m.speaker} />
        <span className="font-medium">{SPEAKER_LABEL[m.speaker]}</span>
      </div>
      {m.error ? (
        <div className="flex gap-2 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13.5px] text-negative">
          <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 whitespace-pre-wrap break-words">{m.error}</div>
        </div>
      ) : (
        <Prose text={m.text} />
      )}
    </div>
  )
}

function LiveMessage({ live }: { live: LiveTurn }) {
  const label = live.speaker === "moderator" ? "主持人正在整理結論" : `${SPEAKER_LABEL[live.speaker]} 正在思考`
  return (
    <div className={cn(live.speaker === "moderator" && "rounded-lg border border-line p-5")}>
      <div className="mb-2 flex items-center gap-2 text-[13px]">
        <AgentMark speaker={live.speaker} />
        <span className="font-medium">{SPEAKER_LABEL[live.speaker]}</span>
        {live.tools.length > 0 && <span className="text-ink-faint">· 查了 {live.tools.length} 次資料</span>}
      </div>
      {live.text ? (
        <Prose text={live.text} streaming />
      ) : (
        <div className="flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
          <ThinkingOrb state={live.speaker === "moderator" ? "weaving" : live.tools.length ? "searching" : "breathing"} size={20} theme="auto" />
          {label}…
        </div>
      )}
    </div>
  )
}

function ParticipantToggle({ id, info, on, onToggle }: { id: AgentId; info?: AgentInfo; on: boolean; onToggle: () => void }) {
  const ready = info?.ready ?? id === "claude"
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!ready}
      aria-pressed={on}
      className={cn(
        "flex min-w-0 flex-1 items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors duration-150",
        on && ready ? "border-ink bg-surface" : "border-line hover:border-line-strong",
        !ready && "cursor-not-allowed opacity-60",
      )}
    >
      <AgentMark speaker={id} className="mt-0.5" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{info?.label ?? id}</span>
        <span className="block text-[12.5px] text-ink-muted">
          {ready ? (id === "claude" ? "嚴謹推理、結構化思考" : "廣泛知識、網路資訊（Antigravity）") : info?.hint ?? "目前無法使用"}
        </span>
      </span>
      <span className={cn("mt-0.5 flex size-4 items-center justify-center rounded-[4px] border", on && ready ? "border-ink bg-ink text-canvas" : "border-line-strong")}>
        {on && ready && <CheckIcon weight="bold" className="size-3" />}
      </span>
    </button>
  )
}

function Rounds({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="inline-flex rounded-sm border border-line p-0.5" role="radiogroup" aria-label="討論輪數">
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => onChange(n)}
          className={cn("h-6 rounded-[4px] px-2.5 text-[12.5px] transition-colors", value === n ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink")}
        >
          {n} 輪
        </button>
      ))}
    </div>
  )
}

function NewDiscussion({ agents, busy, onStart }: { agents: Record<AgentId, AgentInfo> | null; busy: boolean; onStart: (p: { topic: string; participants: AgentId[]; rounds: number; useVault: boolean }) => void }) {
  const [topic, setTopic] = useState("")
  const [picked, setPicked] = useState<AgentId[]>(["claude", "gemini"])
  const [rounds, setRounds] = useState(2)
  const [useVault, setUseVault] = useState(true)
  const ready = (a: AgentId) => agents?.[a]?.ready ?? a === "claude"
  const participants = picked.filter(ready)
  const canStart = topic.trim() && participants.length > 0 && !busy

  return (
    <div className="rise-in mx-auto w-full max-w-[640px] px-6 py-12">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">開一場圓桌討論</h1>
      <p className="mt-1.5 text-[14px] leading-relaxed text-ink-muted">
        讓 Claude 和 Gemini 針對同一個主題輪流發言、互相回應，最後整理出共識與分歧。你可以隨時插話。
      </p>

      <label htmlFor="topic" className="mt-8 block text-[13px] font-medium">主題</label>
      <textarea
        id="topic"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        rows={3}
        placeholder="想讓它們討論什麼？可以是一個問題、一個決定，或一個觀點"
        className="mt-2 block w-full resize-none rounded-lg border border-line bg-surface px-3.5 py-3 text-[15px] leading-relaxed outline-none placeholder:text-ink-faint focus:border-line-strong"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" onClick={() => setTopic(ex)} className="rounded-sm bg-subtle px-2 py-1 text-[12.5px] text-ink-muted hover:text-ink">
            {ex}
          </button>
        ))}
      </div>

      <div className="mt-7 text-[13px] font-medium">參與者</div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        {(["claude", "gemini"] as AgentId[]).map((a) => (
          <ParticipantToggle
            key={a}
            id={a}
            info={agents?.[a]}
            on={picked.includes(a)}
            onToggle={() => setPicked((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))}
          />
        ))}
      </div>
      {participants.length === 1 && (
        <p className="mt-2 text-[12.5px] text-ink-muted">只有一位參與者時，它會和自己的前一輪觀點對話。</p>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3 text-[13px]">
          <span className="font-medium">輪數</span>
          <Rounds value={rounds} onChange={setRounds} />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <Switch size="sm" checked={useVault} onCheckedChange={setUseVault} />
          參考我的知識庫
        </label>
      </div>

      <Button size="lg" className="mt-8" disabled={!canStart} onClick={() => onStart({ topic: topic.trim(), participants, rounds, useVault })}>
        <PlayIcon weight="fill" />
        開始討論
      </Button>
      <p className="mt-2 text-[12px] text-ink-faint">討論全程唯讀，不會修改你的筆記。每次發言約 10–30 秒。</p>
    </div>
  )
}

type Props = { id?: string; agents: Record<AgentId, AgentInfo> | null; vaultName: string; onBusy: (busy: boolean) => void }

export function DiscussView({ id, agents, vaultName, onBusy }: Props) {
  const [list, setList] = useState<DiscussionSummary[] | null>(null)
  const refreshList = () => api.discussions().then(setList, () => setList([]))
  const d = useDiscussion(refreshList)
  const [reply, setReply] = useState("")
  const [more, setMore] = useState(1)
  const [saving, setSaving] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    refreshList()
  }, [])
  useEffect(() => onBusy(d.running), [d.running, onBusy])

  // Route ↔ state: a new discussion gets its own URL as soon as the server creates it.
  useEffect(() => {
    if (d.discussion && d.discussion.id !== id && d.running) navigate({ view: "discuss", id: d.discussion.id }, { replace: true })
  }, [d.discussion, id, d.running])
  useEffect(() => {
    if (d.running) return
    if (!id) d.reset()
    else if (d.discussion?.id !== id) d.load(id).catch(() => navigate({ view: "discuss" }, { replace: true }))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight
  }, [d.discussion, d.live])

  const save = async () => {
    if (!d.discussion) return
    setSaving(true)
    try {
      const { path } = await api.saveDiscussion(d.discussion.id)
      d.setDiscussion({ ...d.discussion, note: path })
      refreshList()
      toast.success("已存成筆記", { description: path })
    } catch (e) {
      toast.error("無法存成筆記", { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const disc = d.discussion
  const showThread = Boolean(id || disc)

  // Group messages with round dividers
  const items: React.ReactNode[] = []
  let lastRound = 0
  for (const [i, m] of (disc?.messages ?? []).entries()) {
    if (m.speaker !== "user" && m.round !== lastRound) {
      lastRound = m.round
      items.push(<RoundDivider key={`r${m.round}-${i}`} round={m.round} />)
    }
    items.push(<Message key={i} m={m} />)
  }
  if (d.live && d.live.speaker !== "moderator" && d.live.round !== lastRound) items.push(<RoundDivider key="live-r" round={d.live.round} />)

  return (
    <div className="flex h-full min-h-0">
      {/* Discussion list */}
      <div className={cn("flex w-full flex-col border-line lg:w-[300px] lg:shrink-0 lg:border-r", showThread && "hidden lg:flex")}>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-5">
          <h1 className="text-[15px] font-semibold tracking-[-0.01em]">討論</h1>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" asChild disabled={d.running}>
            <a href={href({ view: "discuss" })}>
              <PlusIcon />
              新討論
            </a>
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {list === null ? (
            <div className="space-y-3 p-3">{[60, 80, 50].map((w) => <Skeleton key={w} className="h-3.5 bg-subtle" style={{ width: `${w}%` }} />)}</div>
          ) : list.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <ChatsCircleIcon className="mx-auto size-6 text-ink-faint" />
              <p className="mt-3 text-[13.5px] font-medium">還沒有討論</p>
              <p className="mt-1 text-[12.5px] text-ink-muted">在右邊輸入主題開始第一場。</p>
            </div>
          ) : (
            <ul className="space-y-px">
              {list.map((x) => (
                <li key={x.id}>
                  <a
                    href={href({ view: "discuss", id: x.id })}
                    className={cn("block rounded-md px-3 py-2.5 transition-colors", x.id === (disc?.id ?? id) ? "bg-subtle" : "hover:bg-subtle/60")}
                  >
                    <div className="line-clamp-2 text-[13.5px] leading-snug text-ink">{x.topic}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-muted">
                      {x.participants.map((p) => <AgentMark key={p} speaker={p} className="size-3.5 [&_svg]:size-2" />)}
                      <span>{x.rounds} 輪 · {timeAgo(x.updated)}</span>
                      {x.note && <span className="text-positive">· 已存成筆記</span>}
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Thread or new-discussion form */}
      <div className={cn("min-w-0 flex-1 flex-col", showThread ? "flex" : "hidden lg:flex")}>
        {!showThread ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <NewDiscussion agents={agents} busy={d.running} onStart={d.start} />
          </div>
        ) : (
          <>
            <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-4 py-2 lg:px-6">
              <Button variant="ghost" size="icon-sm" className="lg:hidden" asChild aria-label="返回列表">
                <a href={href({ view: "discuss" })}>
                  <ArrowLeftIcon />
                </a>
              </Button>
              <h2 className="line-clamp-2 min-w-0 flex-1 text-[15px] font-semibold tracking-[-0.01em]">{disc?.topic ?? "載入中…"}</h2>
              {disc?.note ? (
                <Button variant="outline" size="sm" asChild>
                  <a href={obsidianUrl(vaultName, disc.note)}>
                    <ArrowSquareOutIcon />
                    在 Obsidian 開啟
                  </a>
                </Button>
              ) : (
                disc && disc.messages.length > 0 && (
                  <Button variant="outline" size="sm" onClick={save} disabled={saving || d.running}>
                    <FloppyDiskIcon />
                    存成筆記
                  </Button>
                )
              )}
            </header>

            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto w-full max-w-[720px] space-y-7 px-6 py-8">
                {!disc ? (
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-1/3 bg-subtle" />
                    <Skeleton className="h-4 w-11/12 bg-subtle" />
                    <Skeleton className="h-4 w-4/5 bg-subtle" />
                  </div>
                ) : (
                  <>
                    {items}
                    {d.live && <LiveMessage live={d.live} />}
                    {disc.summary && !(d.live?.speaker === "moderator") && (
                      <section className="rise-in rounded-lg border border-line bg-surface p-5">
                        <div className="mb-3 flex items-center gap-2 text-[13px]">
                          <AgentMark speaker="moderator" />
                          <span className="font-medium">主持人總結</span>
                        </div>
                        <Prose text={disc.summary} />
                      </section>
                    )}
                    {d.error && (
                      <div className="flex gap-2 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13.5px] text-negative">
                        <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
                        <div className="min-w-0 whitespace-pre-wrap break-words">{d.error}</div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {disc && (
              <div className="mx-auto w-full max-w-[720px] px-4 pb-4 sm:px-6 sm:pb-6">
                <div className="rounded-xl border border-line bg-surface shadow-lift focus-within:border-line-strong">
                  <label htmlFor="interject" className="sr-only">插話</label>
                  <textarea
                    id="interject"
                    rows={1}
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    disabled={d.running}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                        e.preventDefault()
                        if (!d.running) {
                          d.resume(reply, more)
                          setReply("")
                        }
                      }
                    }}
                    placeholder={d.running ? "討論進行中…" : "插話：補充你的想法、追問，或指定方向（也可以留空直接繼續）"}
                    className="block max-h-40 w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed outline-none placeholder:text-ink-faint"
                  />
                  <div className="flex items-center gap-2 px-2 pb-2 pl-3">
                    <span className="text-[12.5px] text-ink-muted">再討論</span>
                    <Rounds value={more} onChange={setMore} />
                    <span className="flex-1" />
                    {d.running ? (
                      <Button size="sm" variant="secondary" onClick={d.stop}>
                        <StopIcon weight="fill" className="size-3.5" />
                        停止
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => {
                          d.resume(reply, more)
                          setReply("")
                        }}
                      >
                        <PlayIcon weight="fill" />
                        {reply.trim() ? "插話並繼續" : "繼續討論"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
