import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { api, type World } from "@/lib/api"

/** A 系統 notice: game events read like messages from the system window. */
export function notify(message: string, detail?: string) {
  toast(`【系統】${message}`, detail ? { description: detail } : undefined)
}

/** The game world (level, gold, skills, gates, shop) plus a helper to run actions on it. */
export function useWorld() {
  const [w, setW] = useState<World | null>(null)
  const load = useCallback(() => api.world().then(setW, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
    window.addEventListener("focus", load)
    return () => window.removeEventListener("focus", load)
  }, [load])

  const act = useCallback(async (action: string, body: object, success?: string) => {
    try {
      const next = await api.worldAction(action, body)
      setW(next)
      if (success) notify(success)
      for (const s of next.new_skills) notify(`習得技能「${s}」`)
      return next
    } catch (e) {
      toast.error((e as Error).message)
      return null
    }
  }, [])

  return { w, load, act }
}
