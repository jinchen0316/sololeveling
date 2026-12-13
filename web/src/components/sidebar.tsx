import {
  StorefrontIcon,
  SwordIcon,
  DesktopIcon,
  ScanIcon,
  MoonIcon,
  AtomIcon,
  CarProfileIcon,
  WineIcon,
  ChartLineUpIcon,
  BrainIcon,
  TranslateIcon,
  PenNibIcon,
  GhostIcon,
  NotePencilIcon,
  FloppyDiskIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SunHorizonIcon,
  SunIcon,
} from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ThreadSummary } from "@/lib/api"
import { STATIC, viewEnabled } from "@/lib/features"
import { openQuickLog } from "@/lib/quick-log"
import { timeAgo } from "@/lib/format"
import { href, type Route } from "@/lib/router"
import type { ThemePref } from "@/lib/theme"
import { cn } from "@/lib/utils"

type Props = {
  route: Route
  threads: ThreadSummary[] | null
  activeThread: string | null
  running: boolean
  theme: ThemePref
  onTheme: () => void
  onNewChat: () => void
  onNavigate?: () => void
  onSearch?: () => void
  onBackup?: () => void
}

// The world map: places grouped like a game menu. Secondary pages live under the one they belong to.
const ALL_NAV = [
  { view: "today", label: "狀態", code: "STATUS", group: "角色", icon: SunHorizonIcon, owns: ["today", "vit", "skills"] },
  { view: "shop", label: "商店", code: "SHOP", group: "角色", icon: StorefrontIcon, owns: ["shop", "showroom"] },
  { view: "gates", label: "副本", code: "DUNGEON", group: "冒險", icon: SwordIcon, owns: ["gates"] },
  { view: "shadow", label: "影子", code: "SHADOW", group: "冒險", icon: GhostIcon, owns: ["shadow", "chat", "discuss"] },
  { view: "writing", label: "工作檯", code: "WORKBENCH", group: "修練", icon: PenNibIcon, owns: ["writing", "newsletters"] },
  { view: "vault", label: "知識庫", code: "KNOWLEDGE", group: "修練", icon: BrainIcon,
    owns: ["vault", "graph", "cards", "wiki", "studio", "compose"] },
  { view: "hardknow", label: "書庫", code: "ARCHIVE", group: "修練", icon: AtomIcon, owns: ["hardknow", "books", "research"] },
  { view: "lang", label: "語言", code: "LINGO", group: "修練", icon: TranslateIcon, owns: ["lang"] },
  { view: "company", label: "市場", code: "MARKET", group: "修練", icon: ChartLineUpIcon, owns: ["company", "quant", "paper"] },
  { view: "cars", label: "車庫", code: "GARAGE", group: "興趣", icon: CarProfileIcon, owns: ["cars", "carcompare", "carknow", "carnews"] },
  { view: "drinks", label: "酒窖", code: "CELLAR", group: "興趣", icon: WineIcon, owns: ["drinks", "drinkknow"] },
] as const
export const NAV = ALL_NAV.filter((n) => viewEnabled(n.view))

/** Pages that share one menu entry switch between each other with tabs in the window's title bar. */
const ALL_SUBTABS: { view: string; label: string; also?: string[] }[][] = [
  [{ view: "shop", label: "道具與獎勵" }, { view: "showroom", label: "收藏室" }],
  [{ view: "vault", label: "資料庫", also: ["graph", "studio", "compose"] }, { view: "cards", label: "卡片盒" }, { view: "wiki", label: "Wiki" }],
  [{ view: "cars", label: "車款圖鑑" }, { view: "carcompare", label: "比較" }, { view: "carknow", label: "汽車知識" }, { view: "carnews", label: "車壇新聞" }],
  [{ view: "drinks", label: "酒款圖鑑" }, { view: "drinkknow", label: "酒類知識" }],
  [{ view: "company", label: "企業研究" }, { view: "quant", label: "策略回測" }, { view: "paper", label: "模擬帳戶" }],
  [{ view: "hardknow", label: "知識地圖" }, { view: "books", label: "我的書架" }, { view: "research", label: "前沿動態" }],
]
export const SUBTABS = ALL_SUBTABS.map((g) => g.filter((t) => viewEnabled(t.view))).filter((g) => g.length)

export const THEME = {
  hud: { icon: ScanIcon, label: "系統" },
  system: { icon: DesktopIcon, label: "跟隨系統" },
  light: { icon: SunIcon, label: "淺色" },
  dark: { icon: MoonIcon, label: "深色" },
}

export function Sidebar({ route, threads, activeThread, running, theme, onTheme, onNewChat, onNavigate, onSearch, onBackup }: Props) {
  const ThemeIcon = THEME[theme].icon
  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="flex h-14 shrink-0 items-center gap-2.5 px-4">
        <span className="flex size-6 items-center justify-center rounded-[6px] bg-ink text-canvas" aria-hidden>
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 5l4 7 4-7" />
          </svg>
        </span>
        <span className="text-[14px] font-semibold tracking-[-0.01em]">{STATIC ? "升級系統" : "Vault Agent"}</span>
        <span className="flex-1" />
        {STATIC ? (
          <>
            <Button variant="ghost" size="icon-sm" onClick={() => openQuickLog()} aria-label="快速記錄" title="快速記錄"><PlusIcon className="size-[17px]" /></Button>
            <Button variant="ghost" size="icon-sm" onClick={onSearch} aria-label="搜尋" title="搜尋（Ctrl+K）"><MagnifyingGlassIcon className="size-[17px]" /></Button>
          </>
        ) : <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onNewChat} disabled={running} aria-label="新對話">
              <NotePencilIcon className="size-[17px]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">新對話</TooltipContent>
        </Tooltip>}
      </div>

      <nav className="space-y-0.5 px-2 select-none" aria-label="主要導覽">
        {NAV.map(({ view, label, icon: Icon, owns }) => {
          const active = (owns as readonly string[]).includes(route.view)
          return (
            <a
              key={view}
              href={href({ view } as Route)}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-8 items-center gap-2.5 rounded-sm px-2.5 text-[13.5px] transition-colors duration-150",
                active ? "bg-subtle font-medium text-ink" : "text-ink-muted hover:bg-subtle/70 hover:text-ink",
              )}
            >
              <Icon className="size-[17px]" weight={active ? "fill" : "regular"} />
              {label}
              {view === "shadow" && running && <span className="ml-auto size-1.5 animate-pulse rounded-full bg-caution" aria-label="執行中" />}
            </a>
          )
        })}
      </nav>

      {STATIC ? <div className="flex-1" /> : <div className="mt-6 flex min-h-0 flex-1 flex-col">
        <h2 className="px-4.5 pb-1.5 text-[12px] font-medium text-ink-faint">最近</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {threads === null ? (
            <div className="space-y-2 px-2.5 py-1">
              {[70, 55, 80].map((w) => (
                <div key={w} className="h-3 animate-pulse rounded bg-subtle" style={{ width: `${w}%` }} />
              ))}
            </div>
          ) : threads.length === 0 ? (
            <p className="px-2.5 py-1 text-[12.5px] leading-relaxed text-ink-faint">你的對話會出現在這裡。</p>
          ) : (
            <ul className="space-y-px">
              {threads.slice(0, 15).map((t) => {
                const active = route.view === "chat" && t.id === activeThread
                return (
                  <li key={t.id}>
                    <a
                      href={href({ view: "chat", thread: t.id })}
                      onClick={onNavigate}
                      title={`${t.title}\n${timeAgo(t.updated)}`}
                      className={cn(
                        "block truncate rounded-sm px-2.5 py-1.5 text-[13px] transition-colors duration-150",
                        active ? "bg-subtle text-ink" : "text-ink-muted hover:bg-subtle/70 hover:text-ink",
                      )}
                    >
                      {t.title}
                    </a>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>}

      <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 py-2">
        {STATIC && <Button variant="ghost" size="sm" onClick={onBackup}><FloppyDiskIcon />備份</Button>}
        {STATIC ? <span className="flex-1" /> : <>
        <span className={cn("ml-1 size-1.5 rounded-full", running ? "animate-pulse bg-caution" : "bg-positive")} aria-hidden />
        <span className="ml-1.5 flex-1 text-[12.5px] text-ink-muted">{running ? "執行中" : "待命中"}</span>
        </>}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-xs" onClick={onTheme} aria-label={`外觀：${THEME[theme].label}`}>
              <ThemeIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">外觀：{THEME[theme].label}</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
