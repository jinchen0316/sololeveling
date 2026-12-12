import { useCallback, useRef, useState } from "react"
import { api, type AgentId, type ChangeSet, type RunRecord } from "@/lib/api"

export type ToolCall = {
  id: string
  name: string
  input: string
  result?: string
  isError?: boolean
  done: boolean
}

export type Turn = {
  id: string
  prompt: string
  agent: AgentId
  routedReason?: string
  google?: boolean
  model: string
  readonly: boolean
  status: "running" | "done" | "error" | "stopped"
  text: string
  tools: ToolCall[]
  error?: string
  durationMs?: number
  changes?: ChangeSet | null
  reverted?: boolean
}

export type RunOptions = { agent: AgentId; model: string; readonly: boolean; routedReason?: string; google?: boolean; army?: boolean }

type ServerEvent =
  | { type: "started"; run_id: string; thread: string }
  | { type: "init"; session_id: string; thread: string }
  | { type: "message_start" }
  | { type: "delta"; text: string }
  | { type: "tool"; id: string; name: string; input: string }
  | { type: "tool_result"; id: string; content: string; is_error: boolean }
  | { type: "result"; text: string; is_error: boolean; duration_ms?: number; session_id?: string }
  | { type: "error"; message: string }
  | { type: "done"; status: Turn["status"]; changes: ChangeSet | null }

function fromRecord(r: RunRecord): Turn {
  return {
    id: r.id,
    prompt: r.prompt,
    agent: r.agent ?? "claude",
    google: r.google,
    model: r.model,
    readonly: r.readonly,
    status: r.status === "running" ? "stopped" : r.status,
    text: r.result || r.reply || "",
    tools: (r.tools ?? []).map((name, i) => ({ id: `${r.id}-${i}`, name, input: "", done: true })),
    error: r.status === "error" ? r.error || undefined : undefined,
    durationMs: r.duration_ms,
    changes: r.changes,
  }
}

export function useAgent(onSettled?: () => void) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [thread, setThread] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const ws = useRef<WebSocket | null>(null)

  const patchLast = useCallback((fn: (t: Turn) => Turn) => {
    setTurns((all) => (all.length ? [...all.slice(0, -1), fn(all[all.length - 1])] : all))
  }, [])

  const send = useCallback(
    (prompt: string, opts: RunOptions) => {
      if (running || !prompt.trim()) return
      const turn: Turn = {
        id: crypto.randomUUID(),
        prompt,
        agent: opts.agent,
        routedReason: opts.routedReason,
        google: opts.google,
        model: opts.model,
        readonly: opts.readonly,
        status: "running",
        text: "",
        tools: [],
      }
      setTurns((all) => [...all, turn])
      setRunning(true)

      const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/run`)
      ws.current = socket
      let paragraphBreak = false

      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            prompt,
            agent: opts.agent,
            model: opts.model,
            readonly: opts.readonly,
            routed: opts.routedReason,
            google: Boolean(opts.google),
            army: Boolean(opts.army),
            thread,
          }),
        )

      socket.onmessage = (e) => {
        const evt = JSON.parse(e.data) as ServerEvent
        switch (evt.type) {
          case "started":
            setThread(evt.thread)
            break
          case "message_start":
            paragraphBreak = true
            break
          case "delta":
            patchLast((t) => {
              const sep = paragraphBreak && t.text && !t.text.endsWith("\n") ? "\n\n" : ""
              paragraphBreak = false
              return { ...t, text: t.text + sep + evt.text }
            })
            break
          case "tool":
            patchLast((t) => ({ ...t, tools: [...t.tools, { id: evt.id, name: evt.name, input: evt.input, done: false }] }))
            break
          case "tool_result":
            patchLast((t) => ({
              ...t,
              tools: t.tools.map((c) => (c.id === evt.id ? { ...c, result: evt.content, isError: evt.is_error, done: true } : c)),
            }))
            break
          case "result":
            // Keep only the final answer; mid-run narration ("Reading the file…") was just progress.
            patchLast((t) => ({
              ...t,
              text: evt.text || t.text,
              durationMs: evt.duration_ms,
              status: evt.is_error ? "error" : "done",
            }))
            break
          case "error":
            patchLast((t) => ({ ...t, status: "error", error: evt.message }))
            break
          case "done":
            patchLast((t) => ({
              ...t,
              status: t.status === "running" ? evt.status : t.status === "error" && evt.status === "stopped" ? "stopped" : t.status,
              error: evt.status === "stopped" ? undefined : t.error,
              changes: evt.changes,
              tools: t.tools.map((c) => ({ ...c, done: true })),
            }))
            break
        }
      }

      const finish = () => {
        setRunning(false)
        ws.current = null
        onSettled?.()
      }
      socket.onclose = finish
      socket.onerror = () => {
        patchLast((t) => (t.status === "running" ? { ...t, status: "error", error: "與後端的連線中斷了。請確認 dashboard 伺服器仍在執行。" } : t))
      }
    },
    [running, thread, patchLast, onSettled],
  )

  const stop = useCallback(() => {
    if (running) api.stop().catch(() => undefined)
  }, [running])

  const reset = useCallback(() => {
    if (running) return
    setTurns([])
    setThread(null)
  }, [running])

  const load = useCallback(async (id: string) => {
    const runs = await api.thread(id)
    setTurns(runs.map(fromRecord))
    setThread(id)
  }, [])

  const markReverted = useCallback((turnId: string) => {
    setTurns((all) => all.map((t) => (t.id === turnId ? { ...t, reverted: true } : t)))
  }, [])

  return { turns, thread, running, send, stop, reset, load, markReverted }
}
