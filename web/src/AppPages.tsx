import { useEffect, useState } from "react"
import { ListIcon } from "@phosphor-icons/react"
import { Toaster } from "sonner"
import { CommandPalette } from "@/components/command-palette"
import { HudShell } from "@/components/hud-shell"
import { QuickLog } from "@/components/mobile"
import { RestTimerDock } from "@/components/rest-timer"
import { Sidebar } from "@/components/sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useQuickLogRequests } from "@/lib/quick-log"
import { useRoute } from "@/lib/router"
import { useTheme } from "@/lib/theme"
import { Backup } from "@/static/backup"
import { GatesView } from "@/views/gates-view"
import { ShopView } from "@/views/shop-view"
import { ShowroomView } from "@/views/showroom-view"
import { SkillsView } from "@/views/skills-view"
import { StatusHub } from "@/views/status-hub"
import { TodayView } from "@/views/today-view"
import { VitView } from "@/views/vit-view"

const none = () => undefined

/** The web version (GitHub Pages): only the pages that run without dashboard.py. See lib/features.ts. */
export default function App() {
  const route = useRoute()
  const { pref, cycle } = useTheme()
  const [drawer, setDrawer] = useState(false)
  const [finder, setFinder] = useState(false)
  const [backup, setBackup] = useState(false)
  const [log, setLog] = useState<{ open: boolean; kind?: string }>({ open: false })
  useQuickLogRequests((kind) => setLog({ open: true, kind }))

  useEffect(() => {
    if (pref === "hud") return // the 系統 layout has its own shortcut
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setFinder((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [pref])

  const views = (
    <>
      {(route.view === "today" || route.view === "vit" || route.view === "skills") && (
        <StatusHub route={route} status={<TodayView vaultName="" />} body={<VitView vaultName="" busy={false} />} skills={<SkillsView />} />
      )}
      {route.view === "gates" && <GatesView />}
      {route.view === "shop" && <ShopView />}
      {route.view === "showroom" && <ShowroomView />}
    </>
  )
  const shared = (
    <>
      <QuickLog open={log.open} kind={log.kind} onClose={() => setLog({ open: false })} />
      <Backup open={backup} onClose={() => setBackup(false)} />
      <Toaster
        position="bottom-right"
        toastOptions={{ classNames: { toast: "!rounded-lg !border !border-line !bg-surface !text-ink !shadow-lift !font-sans", description: "!text-ink-muted" } }}
      />
    </>
  )

  if (pref === "hud") {
    return (
      <TooltipProvider delayDuration={300}>
        <HudShell route={route} threads={null} activeThread={null} running={false} theme={pref} onTheme={cycle} onNewChat={none} onBackup={() => setBackup(true)} vaultName="">
          {views}
        </HudShell>
        {shared}
      </TooltipProvider>
    )
  }

  const sidebar = (
    <Sidebar route={route} threads={null} activeThread={null} running={false} theme={pref} onTheme={cycle} onNewChat={none}
      onNavigate={() => setDrawer(false)} onSearch={() => setFinder(true)} onBackup={() => setBackup(true)} />
  )
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-dvh min-h-0 bg-canvas text-ink">
        <aside className="hidden w-[260px] shrink-0 border-r border-line md:block">{sidebar}</aside>
        <Sheet open={drawer} onOpenChange={setDrawer}>
          <SheetContent side="left" className="w-[280px] gap-0 p-0 [&>button]:hidden">
            <SheetTitle className="sr-only">導覽</SheetTitle>
            {sidebar}
          </SheetContent>
        </Sheet>
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3 md:hidden">
            <Button variant="ghost" size="icon-sm" onClick={() => setDrawer(true)} aria-label="開啟導覽"><ListIcon className="size-[18px]" /></Button>
            <span className="text-[14px] font-semibold">升級系統</span>
          </div>
          <div className="min-h-0 flex-1">{views}</div>
        </main>
      </div>
      <CommandPalette open={finder} onClose={() => setFinder(false)} vaultName="" />
      <RestTimerDock hidden={["today", "vit", "skills"].includes(route.view)} />
      {shared}
    </TooltipProvider>
  )
}
