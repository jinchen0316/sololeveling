import { memo, useState } from "react"
import { BookOpenTextIcon, CaretRightIcon, CheckIcon, CopyIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { AgentMark, SPEAKER_LABEL } from "@/components/agent-mark"
import { ChangeReceipt } from "@/components/change-receipt"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { toolHint, toolMeta } from "@/lib/format"
import { renderMarkdown } from "@/lib/markdown"
import type { ToolCall, Turn } from "@/lib/useAgent"
import { cn } from "@/lib/utils"

const Prose = memo(function Prose({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div
      className={cn("prose-agent", streaming && "is-streaming")}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  )
})

function ToolStep({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false)
  const meta = toolMeta(call.name)
  const hint = toolHint(call.input)
  const hasDetail = Boolean(call.input || call.result)
  return (
    <li>
      <button
        type="button"
        disabled={!hasDetail}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-sm py-1 text-left text-[13px] text-ink-muted enabled:hover:text-ink"
      >
        <span className="flex size-4 shrink-0 items-center justify-center">
          {!call.done ? (
            <span className="size-1.5 animate-pulse rounded-full bg-caution" />
          ) : call.isError ? (
            <XIcon className="size-3.5 text-negative" />
          ) : (
            <CheckIcon className="size-3.5 text-ink-faint" />
          )}
        </span>
        <span className="shrink-0 text-ink">{meta.label}</span>
        {hint && <span className="min-w-0 truncate font-mono text-[12px] text-ink-faint">{hint}</span>}
      </button>
      {open && (
        <pre className="rise-in mb-1.5 ml-6 max-h-60 overflow-auto rounded-md bg-subtle px-3 py-2 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all text-ink-muted">
          {call.input}
          {call.result ? `\n\n— 結果 —\n${call.result}` : ""}
        </pre>
      )}
    </li>
  )
}

function Activity({ turn }: { turn: Turn }) {
  const [open, setOpen] = useState(false)
  const running = turn.status === "running"
  const current = [...turn.tools].reverse().find((c) => !c.done)
  const visible = turn.tools.filter((c) => !c.name.endsWith("ToolSearch"))

  if (running && !turn.text) {
    const meta = current ? toolMeta(current.name) : null
    const orb = meta?.orb ?? "breathing"
    return (
      <div className="flex items-center gap-2.5 py-1 text-[13.5px] text-ink-muted" aria-live="polite">
        <ThinkingOrb state={orb} size={20} theme="auto" />
        <span>{meta ? `${meta.running}…` : "思考中…"}</span>
        {visible.length > 0 && <span className="text-ink-faint">· 第 {visible.length} 步</span>}
      </div>
    )
  }
  if (!visible.length) return null

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-sm py-0.5 text-[13px] text-ink-muted hover:text-ink"
      >
        {running ? (
          <ThinkingOrb state={current ? toolMeta(current.name).orb : "working"} size={20} theme="auto" />
        ) : (
          <CaretRightIcon className={cn("size-3.5 transition-transform duration-150", open && "rotate-90")} />
        )}
        已使用 {visible.length} 個工具
      </button>
      {open && <ul className="rise-in mt-1 border-l border-line pl-3">{visible.map((c) => <ToolStep key={c.id} call={c} />)}</ul>}
    </div>
  )
}

type Props = { turn: Turn; vaultName: string; onReverted: () => void; onFileBack?: () => void }

export function AgentTurn({ turn, vaultName, onReverted, onFileBack }: Props) {
  const [copied, setCopied] = useState(false)
  const running = turn.status === "running"

  const copy = async () => {
    await navigator.clipboard.writeText(turn.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  return (
    <article className="group/turn">
      {/* The user's request */}
      <div className="mb-5 flex justify-end">
        <div className="max-w-[85%] rounded-lg bg-subtle px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">
          {turn.prompt}
        </div>
      </div>

      {/* The agent's answer */}
      <div className="min-h-6">
        <div className="mb-2.5 flex items-center gap-2 text-[12.5px]">
          <AgentMark speaker={turn.agent} />
          <span className="font-medium text-ink">{SPEAKER_LABEL[turn.agent]}</span>
          {(turn.google || turn.readonly) && (
            <span className="text-ink-faint">{[turn.google && "使用 Google", turn.readonly && "唯讀"].filter(Boolean).join(" · ")}</span>
          )}
        </div>
        <Activity turn={turn} />
        {turn.text && <Prose text={turn.text} streaming={running} />}

        {turn.status === "stopped" && (
          <p className="mt-3 text-[13px] text-ink-muted">已停止。已完成的修改仍保留，可以在下方還原。</p>
        )}
        {turn.error && (
          <div className="mt-3 flex gap-2 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13.5px] text-negative">
            <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 whitespace-pre-wrap break-words">{turn.error}</div>
          </div>
        )}

        {turn.changes && turn.changes.files.length > 0 && (
          <ChangeReceipt changes={turn.changes} vaultName={vaultName} reverted={turn.reverted} onReverted={onReverted} />
        )}

        {!running && turn.text && (
          <div className="mt-2 flex h-7 items-center gap-1 text-[12px] text-ink-faint opacity-0 transition-opacity duration-150 group-hover/turn:opacity-100 focus-within:opacity-100">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-xs" onClick={copy} aria-label="複製回覆">
                  {copied ? <CheckIcon /> : <CopyIcon />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{copied ? "已複製" : "複製回覆"}</TooltipContent>
            </Tooltip>
            {onFileBack && (
              <Button variant="ghost" size="xs" onClick={onFileBack} className="text-ink-faint hover:text-ink">
                <BookOpenTextIcon />
                存回 Wiki
              </Button>
            )}
            {turn.durationMs !== undefined && <span className="tabular-nums">{(turn.durationMs / 1000).toFixed(1)} 秒</span>}
            <span>·</span>
            <span>{turn.agent === "gemini" && turn.model === "auto" ? "Gemini 自動選模型" : <span className="capitalize">{turn.model}</span>}</span>
          </div>
        )}
      </div>
    </article>
  )
}
