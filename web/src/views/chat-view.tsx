import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowDownIcon } from "@phosphor-icons/react"
import { ActionIcon } from "@/components/action-icon"
import { AgentTurn } from "@/components/agent-turn"
import { Composer, type ComposerHandle, type Prefs } from "@/components/composer"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { AgentId, AgentInfo, QuickAction } from "@/lib/api"
import { greeting } from "@/lib/format"
import type { RunOptions, Turn } from "@/lib/useAgent"

type Props = {
  turns: Turn[]
  running: boolean
  loading: boolean
  actions: QuickAction[]
  vaultName: string
  agents: Record<AgentId, AgentInfo> | null
  prefs: Prefs
  onPrefs: (p: Prefs) => void
  onSend: (text: string, opts: RunOptions) => void
  onStop: () => void
  onReverted: (turnId: string) => void
}

function EmptyState({ actions, onPick }: { actions: QuickAction[]; onPick: (a: QuickAction) => void }) {
  return (
    <div className="rise-in mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-6 pb-8">
      <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-ink">{greeting()}，想做什麼？</h1>
      <p className="mt-2 text-[14.5px] text-ink-muted">直接說就好，會自動交給最適合的 AI。</p>
      <ul className="mt-8">
        {actions.slice(0, 4).map((a) => (
          <li key={a.label}>
            <button
              type="button"
              onClick={() => onPick(a)}
              className="group flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors hover:bg-subtle"
            >
              <ActionIcon name={a.icon} className="size-[18px] shrink-0 text-ink-faint transition-colors group-hover:text-ink" />
              <span className="text-[14px] text-ink">{a.label}</span>
              {a.description && <span className="truncate text-[13px] text-ink-faint">{a.description}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function LoadingThread() {
  return (
    <div className="mx-auto w-full max-w-[720px] space-y-10 px-6 py-10">
      {[0, 1].map((i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="ml-auto h-10 w-2/5 rounded-lg bg-subtle" />
          <Skeleton className="h-4 w-11/12 bg-subtle" />
          <Skeleton className="h-4 w-4/5 bg-subtle" />
          <Skeleton className="h-4 w-3/5 bg-subtle" />
        </div>
      ))}
    </div>
  )
}

// Karpathy's LLM Wiki: a good answer becomes a wiki page instead of disappearing into chat history.
const FILE_BACK =
  "把你上一個回答存回 Wiki：照 CLAUDE.md 的「Wiki」規則，在 AI/Wiki/筆記/ 用 create_note 建一頁（標題用問題的重點），保留 [[引用]]；" +
  "把它連到相關的概念／主題頁（在那些頁的「## 相關」加反向連結），更新 AI/Wiki/index.md 的「筆記」分類，並在 AI/Wiki/log.md 追加 `## [日期] file | 頁名`。" +
  "完成後簡短說明建了什麼、連到哪些頁。"

export function ChatView(props: Props) {
  const { turns, running, loading, actions, vaultName, agents, prefs, onPrefs, onSend, onStop, onReverted } = props
  const scroller = useRef<HTMLDivElement>(null)
  const composer = useRef<ComposerHandle>(null)
  const pinned = useRef(true)
  const [showJump, setShowJump] = useState(false)

  // Follow the stream only while the reader is already at the bottom.
  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    pinned.current = atBottom
    setShowJump(!atBottom)
  }
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [turns])

  const jump = () => {
    const el = scroller.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
    pinned.current = true
  }

  // "/" focuses the composer from anywhere; Esc stops a running task.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      if (e.key === "/" && !typing) {
        e.preventDefault()
        composer.current?.focus()
      }
      if (e.key === "Escape" && running) onStop()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [running, onStop])

  const pick = (a: QuickAction) => {
    if (a.needsInput) composer.current?.fill(a.prompt)
    else
      onSend(a.prompt, {
        agent: "claude",
        model: prefs.models.claude,
        readonly: Boolean(a.readonly) || prefs.readonly,
        google: a.google,
      })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={scroller} onScroll={onScroll} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        {loading ? (
          <LoadingThread />
        ) : turns.length === 0 ? (
          <EmptyState actions={actions} onPick={pick} />
        ) : (
          <div className="mx-auto w-full max-w-[720px] space-y-12 px-6 pt-10 pb-6">
            {turns.map((t, i) => (
              <div key={t.id} className="rise-in">
                <AgentTurn
                  turn={t}
                  vaultName={vaultName}
                  onReverted={() => onReverted(t.id)}
                  onFileBack={
                    i === turns.length - 1 && !running && t.status === "done"
                      ? () => onSend(FILE_BACK, { agent: "claude", model: prefs.models.claude, readonly: false })
                      : undefined
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="relative mx-auto w-full max-w-[720px] px-4 pb-4 sm:px-6 sm:pb-6">
        {showJump && turns.length > 0 && (
          <Button
            variant="outline"
            size="icon-sm"
            onClick={jump}
            aria-label="捲到最新"
            className="rise-in absolute -top-11 left-1/2 -translate-x-1/2 rounded-full shadow-lift"
          >
            <ArrowDownIcon />
          </Button>
        )}
        <Composer
          ref={composer}
          running={running}
          actions={actions}
          agents={agents}
          prefs={prefs}
          onPrefs={onPrefs}
          onSend={onSend}
          onStop={onStop}
        />
      </div>
    </div>
  )
}
