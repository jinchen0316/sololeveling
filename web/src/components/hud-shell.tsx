import { useEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ClockCounterClockwiseIcon, DeviceMobileIcon, ListIcon, MagnifyingGlassIcon, NotePencilIcon, PlusIcon } from "@phosphor-icons/react"
import { MobileNav, PhoneConnect, QuickLog } from "@/components/mobile"
import { RestTimerDock } from "@/components/rest-timer"
import { CommandPalette } from "@/components/command-palette"
import { NAV, SUBTABS, THEME } from "@/components/sidebar"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { api, type LevelUp, type ThreadSummary } from "@/lib/api"
import { href, type Route } from "@/lib/router"
import type { ThemePref } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { Roadmap } from "@/views/today-view"
import { Gold } from "@/components/world-ui"

// Each place gets a system code name for its window title.
const CODE: Record<string, [string, string]> = {
  today: ["STATUS", "狀態"],
  skills: ["SKILL", "技能與職業"],
  shop: ["SHOP", "商店"],
  showroom: ["SHOP", "商店"],
  gates: ["DUNGEON", "副本"],
  books: ["ARCHIVE", "書庫"],
  company: ["MARKET", "市場"],
  cars: ["GARAGE", "車庫"],
  carcompare: ["GARAGE", "車庫"],
  carknow: ["GARAGE", "車庫"],
  carnews: ["GARAGE", "車庫"],
  drinks: ["CELLAR", "酒窖"],
  drinkknow: ["CELLAR", "酒窖"],
  quant: ["MARKET", "市場 · 量化交易（模擬）"],
  paper: ["MARKET", "市場 · 量化交易（模擬）"],
  research: ["ARCHIVE", "書庫"],
  lang: ["LINGO", "語言學習"],
  cards: ["KNOWLEDGE", "知識庫"],
  chess: ["DUNGEON", "副本"],
  writing: ["WORKBENCH", "工作檯"],
  chat: ["COMMS", "與影子通訊"],
  discuss: ["COUNCIL", "圓桌討論"],
  newsletters: ["INTEL", "情報"],
  hardknow: ["ARCHIVE", "書庫"],
  vit: ["VITALITY", "體質"],
  shadow: ["SHADOW", "影子"],
  vault: ["KNOWLEDGE", "知識庫"],
  graph: ["KNOWLEDGE", "知識庫"],
  wiki: ["KNOWLEDGE", "知識庫"],
  studio: ["STUDIO", "NotebookLM"],
  compose: ["COMPOSE", "撰寫"],
  changes: ["LOG", "變更紀錄"],
}

type Props = {
  route: Route
  threads: ThreadSummary[] | null
  activeThread: string | null
  running: boolean
  theme: ThemePref
  onTheme: () => void
  onNewChat: () => void
  onAsk: (prompt: string) => void
  vaultName: string
  children: ReactNode
}

/** 「STANDBY」 in the top bar: opens the improvement list (what the system could do next). */
function Standby({ running, onAsk }: { running: boolean; onAsk: (prompt: string) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) =>
      !box.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("mousedown", close)
      document.removeEventListener("keydown", esc)
    }
  }, [open])
  return (
    <div ref={box} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="sys-label opacity-80 hover:opacity-100 hover:text-white"
        title="接下來可以改進的"
      >
        {running ? "processing" : "standby"} ▾
      </button>
      {open && createPortal(
        // Rendered on <body>: the top bar clips its own overflow.
        <div ref={panel} className="sys-window rise-in !fixed top-[72px] right-4 z-50 max-h-[75vh] w-[min(600px,92vw)] !overflow-y-auto p-5 md:right-6">
          <span className="sys-corner tl" />
          <span className="sys-corner br" />
          <Roadmap
            busy={running}
            onAsk={(p) => {
              setOpen(false)
              onAsk(p)
            }}
          />
        </div>,
        document.body,
      )}
    </div>
  )
}

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(t)
  }, [])
  const d = now.toLocaleDateString("zh-TW", { month: "2-digit", day: "2-digit", weekday: "short" })
  const t = now.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hour12: false })
  return (
    <span className="font-mono text-[12px] tracking-[0.18em] text-[rgb(219_232_255/0.75)] tabular-nums">
      {d} <span className="sys-glow-text ml-1 text-[13px]">{t}</span>
    </span>
  )
}

function Player({ route, compact }: { route: Route; compact?: boolean }) {
  const [d, setD] = useState<LevelUp | null>(null)
  useEffect(() => {
    const load = () => api.levelup().then(setD, () => undefined)
    load()
    window.addEventListener("focus", load)
    return () => window.removeEventListener("focus", load)
  }, [route.view])
  if (!d) return <span className="sys-label opacity-60">player</span>
  const pct = Math.min(100, Math.round(((d.xp - d.level_floor) / Math.max(1, d.level_next - d.level_floor)) * 100))
  if (compact)
    return (
      <a href={href({ view: "today" })} className="flex items-center gap-2">
        <span className="sys-glow-text font-mono text-[13px] font-semibold">Lv.{d.level}</span>
        <span className="font-mono text-[11px] text-[rgb(219_232_255/0.7)]">{d.rank}</span>
        <Gold value={d.gold} className="text-[12px]" />
      </a>
    )
  return (
    <a href={href({ view: "today" })} className="flex items-center gap-3" title={`EXP ${d.xp - d.level_floor} / ${d.level_next - d.level_floor}`}>
      <span className="sys-label">player</span>
      <span className="sys-glow-text font-mono text-[14px] font-semibold">Lv.{d.level}</span>
      <span className="font-mono text-[12px] text-[rgb(219_232_255/0.7)]">RANK {d.rank}</span>
      {d.job && <span className="text-[12px] text-[rgb(219_232_255/0.8)]">{d.job.name}</span>}
      <span className="sys-bar hidden w-28 lg:block">
        <i style={{ width: `${pct}%` }} />
      </span>
      <Gold value={d.gold} className="text-[12.5px]" />
      {d.spare_points > 0 && <span className="sys-label !text-[rgb(255_210_120)]">+{d.spare_points} pt</span>}
    </a>
  )
}

function Menu({ route, running, onNavigate }: Pick<Props, "route" | "running"> & { onNavigate?: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <nav className="sys-window min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-3" aria-label="主要導覽">
        <span className="sys-corner tl" />
        <span className="sys-corner br" />
        <p className="sys-label mb-1 px-2">menu</p>
        <ul className="space-y-1">
          {NAV.map(({ view, label, code, group, icon: Icon, owns }, i) => {
            const active = (owns as readonly string[]).includes(route.view)
            const head = i === 0 || NAV[i - 1].group !== group
            return (
              <li key={view}>
                {head && <p className="sys-label mt-3 mb-1 px-2 text-[9.5px] opacity-60">{group}</p>}
                <a
                  href={href({ view } as Route)}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn("hud-slot flex items-center gap-3 px-3 py-2", active && "on")}
                >
                  <Icon className="size-[18px] shrink-0" weight={active ? "fill" : "regular"} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] leading-tight">{label}</span>
                    <span className="sys-label block text-[9px] opacity-70">{code}</span>
                  </span>
                  {view === "shadow" && running && <span className="sys-dot !bg-[rgb(255_200_97)]" aria-label="執行中" />}
                </a>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}

function SubTabs({ view }: { view: string }) {
  const tabs = SUBTABS.find((g) => g.some((t) => t.view === view || t.also?.includes(view)))
  if (!tabs) return null
  return (
    <nav className="-mx-1 flex w-full gap-1 overflow-x-auto px-1 md:mx-0 md:w-auto md:overflow-visible md:px-0" aria-label="分頁">
      {tabs.map((t) => {
        const on = t.view === view || Boolean(t.also?.includes(view))
        return (
          <a key={t.view} href={href({ view: t.view } as Route)} aria-current={on ? "page" : undefined}
            className={cn("hud-slot shrink-0 px-3 py-1 text-[13px] whitespace-nowrap", on && "on")}>
            {t.label}
          </a>
        )
      })}
    </nav>
  )
}

/** The 系統 theme's layout: the whole site as a holographic system interface. */
export function HudShell({ route, running, theme, onTheme, onNewChat, onAsk, vaultName, children }: Props) {
  const [drawer, setDrawer] = useState(false)
  const [finder, setFinder] = useState(false)
  const [logging, setLogging] = useState(false)
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setFinder((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])
  const [code, zh] = CODE[route.view] ?? ["SYSTEM", ""]
  const ThemeIcon = THEME[theme].icon

  return (
    <div className="flex h-dvh min-h-0 flex-col gap-2 p-2 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:gap-4 md:p-4">
      {/* top status bar */}
      <header className="sys-window flex h-12 shrink-0 items-center gap-3 px-3 md:gap-4 md:px-5">
        <button type="button" className="md:hidden" onClick={() => setDrawer(true)} aria-label="開啟選單">
          <ListIcon className="size-5" />
        </button>
        <span className="flex items-center gap-2">
          <span className={cn("sys-dot", running && "!bg-[rgb(255_200_97)]")} />
          <span className="sys-label sys-glow-text hidden text-[12px] sm:inline">system</span>
        </span>
        <span className="hidden h-4 w-px bg-[rgb(94_203_255/0.3)] sm:block" />
        <span className="hidden sm:block">
          <Player route={route} />
        </span>
        <span className="sm:hidden">
          <Player route={route} compact />
        </span>
        <span className="flex-1" />
        <span className="hidden md:block">
          <Clock />
        </span>
        <span className="hidden h-4 w-px bg-[rgb(94_203_255/0.3)] md:block" />
        <Standby running={running} onAsk={onAsk} />
        <button type="button" onClick={() => setFinder(true)} className="hud-slot hidden items-center gap-2 px-3 py-1 text-[12.5px] text-[rgb(219_232_255/0.6)] md:flex" title="全站搜尋（Ctrl+K）">
          <MagnifyingGlassIcon className="size-4" />搜尋<kbd className="font-mono text-[10.5px] opacity-60">Ctrl K</kbd>
        </button>
        <button type="button" onClick={() => setLogging(true)} className="hud-slot hidden items-center gap-1.5 px-3 py-1 text-[12.5px] text-[rgb(255_210_120)] md:flex" title="快速記錄：運動、飲食、睡眠…">
          <PlusIcon className="size-4" />記錄
        </button>
        <button type="button" onClick={() => setPhone(true)} className="hud-icon max-md:!hidden" aria-label="手機連線" title="手機連線">
          <DeviceMobileIcon className="size-[17px]" />
        </button>
        <button type="button" onClick={onNewChat} disabled={running} className="hud-icon" aria-label="新對話" title="新對話">
          <NotePencilIcon className="size-[17px]" />
        </button>
        <a href={href({ view: "changes" })} className="hud-icon max-md:!hidden" aria-label="變更紀錄" title="變更紀錄（還原 AI 的修改）">
          <ClockCounterClockwiseIcon className="size-[17px]" />
        </a>
        <button type="button" onClick={onTheme} className="hud-icon max-md:!hidden" aria-label={`外觀：${THEME[theme].label}`} title={`外觀：${THEME[theme].label}`}>
          <ThemeIcon className="size-[17px]" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 gap-4">
        <aside className="hidden w-[232px] shrink-0 md:block">
          <Menu route={route} running={running} />
        </aside>

        {/* the page, inside a system window */}
        <section key={code} className="hud-page sys-window flex min-w-0 flex-1 flex-col">
          <span className="sys-corner tl" />
          <span className="sys-corner tr" />
          <span className="sys-corner bl" />
          <span className="sys-corner br" />
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[rgb(94_203_255/0.22)] px-2 py-2 md:h-11 md:flex-nowrap md:px-6 md:py-0">
            <span className="hud-diamond" aria-hidden />
            <span className="sys-label sys-glow-text text-[12px]">{code}</span>
            <span className="text-[13px] whitespace-nowrap text-[rgb(219_232_255/0.7)]">{zh}</span>
            <span className="flex-1" />
            <SubTabs view={route.view} />
          </div>
          <main className="hud-main relative min-h-0 flex-1">{children}</main>
        </section>
      </div>

      <CommandPalette open={finder} onClose={() => setFinder(false)} vaultName={vaultName} />
      <QuickLog open={logging} onClose={() => setLogging(false)} />
      <RestTimerDock hidden={["today", "vit", "skills"].includes(route.view)} />
      <PhoneConnect open={phone} onClose={() => setPhone(false)} />
      <MobileNav route={route} onLog={() => setLogging(true)} onSearch={() => setFinder(true)} onMenu={() => setDrawer(true)} />
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="w-[280px] gap-0 border-0 bg-transparent p-3 shadow-none [&>button]:hidden">
          <SheetTitle className="sr-only">選單</SheetTitle>
          <Menu route={route} running={running} onNavigate={() => setDrawer(false)} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
