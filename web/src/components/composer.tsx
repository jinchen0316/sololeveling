import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react"
import { ArrowUpIcon, CaretDownIcon, ChatsCircleIcon, CheckIcon, EyeIcon, PlusIcon, StopIcon } from "@phosphor-icons/react"
import { ActionIcon } from "@/components/action-icon"
import { AgentMark } from "@/components/agent-mark"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api, type AgentId, type AgentInfo, type QuickAction, type RouteSuggestion } from "@/lib/api"
import { href } from "@/lib/router"
import type { RunOptions } from "@/lib/useAgent"

export const MODELS: Record<AgentId, { id: string; label: string; hint: string }[]> = {
  claude: [
    { id: "sonnet", label: "Sonnet", hint: "日常使用" },
    { id: "opus", label: "Opus", hint: "複雜任務" },
    { id: "haiku", label: "Haiku", hint: "最快" },
  ],
  // Filled from `agy models` at runtime; "auto" lets Antigravity pick.
  gemini: [{ id: "auto", label: "自動", hint: "依任務挑選" }],
}

function modelsFor(agent: AgentId, info?: AgentInfo) {
  if (agent === "claude" || !info?.models?.length) return MODELS[agent]
  return info.models.map((id) => (id === "auto" ? MODELS.gemini[0] : { id, label: id.replace(/^gemini-/, ""), hint: "" }))
}

export type Prefs = { models: Record<AgentId, string>; readonly: boolean }
export type ComposerHandle = { fill: (text: string) => void; focus: () => void }

type Props = {
  running: boolean
  actions: QuickAction[]
  agents: Record<AgentId, AgentInfo> | null
  prefs: Prefs
  onPrefs: (p: Prefs) => void
  onSend: (text: string, opts: RunOptions) => void
  onStop: () => void
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { running, actions, agents, prefs, onPrefs, onSend, onStop },
  ref,
) {
  const [text, setText] = useState("")
  const [suggestion, setSuggestion] = useState<RouteSuggestion | null>(null)
  const [manual, setManual] = useState<AgentId | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [text])

  // Ask the router as the user types (debounced keyword rules on the server).
  useEffect(() => {
    const draft = text.trim()
    if (!draft) {
      setSuggestion(null)
      return
    }
    const t = setTimeout(() => api.route(draft).then(setSuggestion, () => undefined), 220)
    return () => clearTimeout(t)
  }, [text])

  const ready = (a: AgentId) => agents?.[a]?.ready ?? a === "claude"
  const suggested = suggestion?.agent ?? "claude"
  const agent: AgentId = manual ?? (ready(suggested) ? suggested : "claude")
  const models = modelsFor(agent, agents?.[agent])
  const model = models.find((m) => m.id === prefs.models[agent]) ?? models[0]
  const google = agent === "claude" && Boolean(suggestion?.google)
  const label = (a: AgentId) => agents?.[a]?.label ?? (a === "claude" ? "Claude" : "Gemini")

  const selectPlaceholder = (value: string) =>
    requestAnimationFrame(() => {
      const el = area.current
      if (!el) return
      el.focus()
      const m = value.match(/\{[^}]+\}/)
      if (m?.index !== undefined) el.setSelectionRange(m.index, m.index + m[0].length)
    })

  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    fill: (value: string) => {
      setText(value)
      selectPlaceholder(value)
    },
  }))

  const submit = () => {
    if (running || !text.trim()) return
    onSend(text.trim(), {
      agent,
      model: model.id,
      readonly: prefs.readonly,
      routedReason: manual ? undefined : suggestion?.reason,
      google,
    })
    setText("")
    setManual(null)
  }

  const runAction = (a: QuickAction) => {
    if (a.needsInput) {
      setText(a.prompt)
      selectPlaceholder(a.prompt)
    } else {
      onSend(a.prompt, { agent: "claude", model: prefs.models.claude, readonly: Boolean(a.readonly) || prefs.readonly, google: a.google })
    }
  }

  // Only speak up when the pick isn't the everyday default (Claude, no Google).
  const other: AgentId = agent === "claude" ? "gemini" : "claude"
  const hint =
    text.trim() && suggestion && !manual
      ? suggested === "gemini" && !ready("gemini")
        ? `建議交給 Gemini（${suggestion.reason}），但 Gemini 尚未登入`
        : agent === "gemini" || google
          ? `交給 ${label(agent)}：${suggestion.reason}`
          : null
      : manual && suggestion && manual !== suggested
        ? `你選了 ${label(manual)}（建議是 ${label(suggested)}）`
        : null

  return (
    <div className="rounded-xl border border-line bg-surface shadow-lift transition-colors duration-150 focus-within:border-line-strong">
      <label htmlFor="composer-input" className="sr-only">
        給 AI 的指令
      </label>
      <textarea
        id="composer-input"
        ref={area}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Never send while an IME (注音/倉頡) is still composing characters.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault()
            submit()
          }
        }}
        placeholder={running ? "正在處理…" : "想做什麼？"}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-faint"
      />

      <div className="flex items-center gap-1 px-2 pb-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="更多" disabled={running}>
              <PlusIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-60">
            {actions.map((a) => (
              <DropdownMenuItem key={a.label} onSelect={() => runAction(a)}>
                <ActionIcon name={a.icon} />
                {a.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href={href({ view: "discuss" })}>
                <ChatsCircleIcon />
                開一場圓桌討論
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1.5 font-normal" disabled={running}>
              <AgentMark speaker={agent} className="size-4 [&_svg]:size-2.5" />
              {label(agent)}
              <CaretDownIcon className="size-3 text-ink-faint" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-64">
            {(["claude", "gemini"] as AgentId[]).map((a) => (
              <div key={a}>
                <DropdownMenuLabel className="flex items-center gap-2">
                  <AgentMark speaker={a} className="size-4 [&_svg]:size-2.5" />
                  <span className="text-[13px] font-medium text-ink">{label(a)}</span>
                </DropdownMenuLabel>
                {!ready(a) ? (
                  <p className="px-2 pb-2 text-[12px] leading-relaxed text-ink-muted">{agents?.[a]?.hint ?? "目前無法使用"}</p>
                ) : (
                  modelsFor(a, agents?.[a]).map((m) => (
                    <DropdownMenuItem
                      key={m.id}
                      onSelect={() => {
                        setManual(a)
                        onPrefs({ ...prefs, models: { ...prefs.models, [a]: m.id } })
                      }}
                      className="py-1.5 pl-8"
                    >
                      <span className="flex-1 text-ink">{m.label}</span>
                      {m.hint && <span className="text-[12px] text-ink-faint">{m.hint}</span>}
                      {a === agent && m.id === model.id && <CheckIcon className="text-ink" />}
                    </DropdownMenuItem>
                  ))
                )}
              </div>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={prefs.readonly} onCheckedChange={(v) => onPrefs({ ...prefs, readonly: Boolean(v) })}>
              唯讀（不修改任何筆記）
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {prefs.readonly && (
          <span className="flex items-center gap-1 text-[12px] text-info">
            <EyeIcon className="size-3.5" />
            唯讀
          </span>
        )}

        <span className="min-w-0 flex-1 truncate px-2 text-right text-[12px] text-ink-faint">
          {hint}
          {hint && !manual && ready(other) && (
            <button type="button" onClick={() => setManual(other)} className="ml-2 text-ink-muted underline-offset-2 hover:text-ink hover:underline">
              改用 {label(other)}
            </button>
          )}
          {manual && (
            <button type="button" onClick={() => setManual(null)} className="ml-2 text-ink-muted underline-offset-2 hover:text-ink hover:underline">
              恢復建議
            </button>
          )}
        </span>

        {running ? (
          <Button size="icon-sm" variant="secondary" onClick={onStop} aria-label="停止（Esc）">
            <StopIcon weight="fill" className="size-3.5" />
          </Button>
        ) : (
          <Button size="icon-sm" onClick={submit} disabled={!text.trim()} aria-label="送出">
            <ArrowUpIcon weight="bold" />
          </Button>
        )}
      </div>
    </div>
  )
})
