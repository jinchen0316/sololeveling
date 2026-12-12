import { useCallback, useRef, useState } from "react"
import { api, type AgentId, type Discussion, type DiscussionMessage, type Speaker } from "@/lib/api"

export type LiveTurn = { speaker: Speaker; round: number; text: string; tools: string[] }

type Event =
  | { type: "discussion"; discussion: Discussion }
  | { type: "round"; round: number }
  | { type: "speaker_start"; speaker: Speaker; round: number }
  | { type: "message_start" }
  | { type: "delta"; text: string }
  | { type: "tool"; name: string }
  | { type: "tool_result" }
  | ({ type: "speaker_end"; status: "done" | "error" | "stopped" } & DiscussionMessage)
  | { type: "done"; discussion: Discussion | null }
  | { type: "error"; message: string }

export type StartParams = { topic: string; participants: AgentId[]; rounds: number; useVault: boolean }

export function useDiscussion(onSettled?: () => void) {
  const [discussion, setDiscussion] = useState<Discussion | null>(null)
  const [live, setLive] = useState<LiveTurn | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ws = useRef<WebSocket | null>(null)

  const open = useCallback(
    (payload: Record<string, unknown>) => {
      if (running) return
      setRunning(true)
      setError(null)
      const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/discuss`)
      ws.current = socket
      let pendingBreak = false
      socket.onopen = () => socket.send(JSON.stringify(payload))
      socket.onmessage = (e) => {
        const evt = JSON.parse(e.data) as Event
        switch (evt.type) {
          case "discussion":
            setDiscussion(evt.discussion)
            break
          case "speaker_start":
            setLive({ speaker: evt.speaker, round: evt.round, text: "", tools: [] })
            pendingBreak = false
            break
          case "message_start":
            pendingBreak = true
            break
          case "delta":
            setLive((l) => {
              if (!l) return l
              const sep = pendingBreak && l.text && !l.text.endsWith("\n") ? "\n\n" : ""
              pendingBreak = false
              return { ...l, text: l.text + sep + evt.text }
            })
            break
          case "tool":
            setLive((l) => (l ? { ...l, tools: [...l.tools, evt.name] } : l))
            break
          case "speaker_end":
            setLive(null)
            if (evt.status === "stopped") break
            setDiscussion((d) => {
              if (!d) return d
              const msg: DiscussionMessage = { speaker: evt.speaker, text: evt.text, round: evt.round, error: evt.error }
              return evt.speaker === "moderator" ? { ...d, summary: evt.text } : { ...d, messages: [...d.messages, msg] }
            })
            break
          case "done":
            if (evt.discussion) setDiscussion(evt.discussion)
            break
          case "error":
            setError(evt.message)
            break
        }
      }
      socket.onclose = () => {
        setRunning(false)
        setLive(null)
        ws.current = null
        onSettled?.()
      }
      socket.onerror = () => setError("與後端的連線中斷了。請確認 dashboard 伺服器仍在執行。")
    },
    [running, onSettled],
  )

  const start = useCallback(
    (p: StartParams) => {
      setDiscussion(null)
      open({ topic: p.topic, participants: p.participants, rounds: p.rounds, use_vault: p.useVault })
    },
    [open],
  )

  const resume = useCallback(
    (userMessage: string, rounds: number) => {
      if (!discussion) return
      if (userMessage.trim()) {
        // Show the interjection immediately; the server echoes the saved version.
        setDiscussion({
          ...discussion,
          messages: [...discussion.messages, { speaker: "user", text: userMessage.trim(), round: discussion.round }],
        })
      }
      open({ discussion_id: discussion.id, user_message: userMessage, rounds })
    },
    [discussion, open],
  )

  const load = useCallback(async (id: string) => {
    setError(null)
    setDiscussion(await api.discussion(id))
  }, [])

  const reset = useCallback(() => {
    if (!running) {
      setDiscussion(null)
      setError(null)
    }
  }, [running])

  const stop = useCallback(() => {
    if (running) api.stop().catch(() => undefined)
  }, [running])

  return { discussion, setDiscussion, live, running, error, start, resume, load, reset, stop }
}
