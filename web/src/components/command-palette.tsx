import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { NAV, SUBTABS } from "@/components/sidebar"
import { api, obsidianUrl, type SearchHit } from "@/lib/api"
import { STATIC } from "@/lib/features"
import { href, type Route } from "@/lib/router"
import { cn } from "@/lib/utils"

type Item = SearchHit & { key: string }

/** Pages, from the menu and its sub-tabs — matched locally, before the server results. */
const PAGES: SearchHit[] = [
  ...NAV.map((n) => ({ group: "頁面", title: n.label, sub: n.code, action: "route" as const, target: href({ view: n.view } as Route) })),
  ...SUBTABS.flat().map((t) => ({ group: "頁面", title: t.label, sub: "分頁", action: "route" as const, target: href({ view: t.view } as Route) })),
]

/** Ctrl+K: search notes, cards, books, companies, cars, drinks, knowledge topics and pages from anywhere. */
export function CommandPalette({ open, onClose, vaultName }: { open: boolean; onClose: () => void; vaultName: string }) {
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<SearchHit[]>([])
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open) return
    setQ("")
    setHits([])
    setSel(0)
    setTimeout(() => input.current?.focus(), 0)
  }, [open])
  useEffect(() => {
    if (!q.trim()) return setHits([])
    const t = setTimeout(() => api.search(q).then(setHits, () => setHits([])), 180)
    return () => clearTimeout(t)
  }, [q])

  const items: Item[] = useMemo(() => {
    const low = q.trim().toLowerCase()
    const pages = low ? PAGES.filter((p) => p.title.toLowerCase().includes(low) || p.sub.toLowerCase().includes(low)) : []
    const seen = new Set<string>()
    return [...pages, ...hits]
      .map((h) => ({ ...h, key: `${h.group}|${h.title}|${h.target}` }))
      .filter((h) => (seen.has(h.key) ? false : (seen.add(h.key), true)))
      .slice(0, 40)
  }, [q, hits])
  useEffect(() => setSel(0), [items.length])
  useEffect(() => {
    list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" })
  }, [sel])

  const go = (h: SearchHit) => {
    if (h.action === "note") window.location.href = obsidianUrl(vaultName, h.target)
    else window.location.hash = h.target.replace(/^#/, "")
    onClose()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
    else if (e.key === "Enter" && items[sel]) { e.preventDefault(); go(items[sel]) }
    else if (e.key === "Escape") onClose()
  }

  if (!open) return null
  let lastGroup = ""
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[rgb(2_8_18/0.6)] px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="sys-window w-full max-w-[640px]" onMouseDown={(e) => e.stopPropagation()}>
        <span className="sys-corner tl" />
        <span className="sys-corner br" />
        <label className="flex items-center gap-3 border-b border-[rgb(94_203_255/0.25)] px-4 py-3">
          <MagnifyingGlassIcon className="size-5 text-[rgb(94_203_255)]" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder={STATIC ? "搜尋紀錄、道具、收藏、技能、傳送門、頁面…" : "搜尋筆記、卡片、書、公司、車、酒、知識主題、頁面…"}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-[rgb(219_232_255/0.35)]" />
          <kbd className="font-mono text-[11px] text-[rgb(219_232_255/0.4)]">Esc</kbd>
        </label>
        <ul ref={list} className="max-h-[56vh] overflow-y-auto py-2">
          {items.map((h, i) => {
            const head = h.group !== lastGroup
            lastGroup = h.group
            return (
              <li key={h.key}>
                {head && <p className="sys-label px-4 pt-2 pb-1 text-[9.5px]">{h.group}</p>}
                <button type="button" data-i={i} onMouseEnter={() => setSel(i)} onClick={() => go(h)}
                  className={cn("flex w-full items-baseline gap-3 px-4 py-1.5 text-left", i === sel && "bg-[rgb(94_203_255/0.14)]")}>
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">{h.title}</span>
                  <span className="max-w-[45%] shrink-0 truncate text-[11.5px] text-[rgb(219_232_255/0.45)]">{h.sub}</span>
                </button>
              </li>
            )
          })}
          {q.trim() && !items.length && <li className="px-4 py-6 text-center text-[13px] text-[rgb(219_232_255/0.45)]">找不到「{q}」</li>}
          {!q.trim() && <li className="px-4 py-6 text-center text-[12.5px] text-[rgb(219_232_255/0.45)]">輸入關鍵字。↑↓ 選擇，Enter 開啟{STATIC ? "。" : "；筆記和卡片會在 Obsidian 打開。"}</li>}
        </ul>
      </div>
    </div>,
    document.body,
  )
}
