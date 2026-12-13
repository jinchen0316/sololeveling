import { useEffect } from "react"

// Lets any page open the 快速記錄 sheet, optionally on a given kind (the web version's replacement for opening the daily note).
const EVENT = "open-quick-log"
export const openQuickLog = (kind?: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }))

export function useQuickLogRequests(onOpen: (kind?: string) => void) {
  useEffect(() => {
    const on = (e: Event) => onOpen((e as CustomEvent<string | undefined>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
