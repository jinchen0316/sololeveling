import { useCallback, useEffect, useState } from "react"
import { ListIcon } from "@phosphor-icons/react"
import { Toaster } from "sonner"
import type { Prefs } from "@/components/composer"
import { HudShell } from "@/components/hud-shell"
import { DailyBrief } from "@/components/daily-brief"
import { Sidebar } from "@/components/sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { TooltipProvider } from "@/components/ui/tooltip"
import { api, type AgentId, type AgentInfo, type QuickAction, type Status, type ThreadSummary } from "@/lib/api"
import { navigate, useRoute } from "@/lib/router"
import { useTheme } from "@/lib/theme"
import { useAgent, type RunOptions } from "@/lib/useAgent"
import { ChangesView } from "@/views/changes-view"
import { ChatView } from "@/views/chat-view"
import { ComposeView } from "@/views/compose-view"
import { DiscussView } from "@/views/discuss-view"
import { GraphView } from "@/views/graph-view"
import { ArchiveView } from "@/views/archive-view"
import { GatesView } from "@/views/gates-view"
import { ShadowView } from "@/views/shadow-view"
import { WritingView } from "@/views/writing-view"
import { LangView } from "@/views/lang-view"
import { CardsView } from "@/views/cards-view"
import { ChessView } from "@/views/chess-view"
import { QuantView } from "@/views/quant-view"
import { CompanyView } from "@/views/company-view"
import { CarCompareView, CarKnowledgeView, CarNewsView, EncyclopediaView, HobbyKnowledgeView } from "@/views/hobby-view"
import { StatusHub } from "@/views/status-hub"
import { ShowroomView } from "@/views/showroom-view"
import { ShopView } from "@/views/shop-view"
import { SkillsView } from "@/views/skills-view"
import { VitView } from "@/views/vit-view"
import { WikiView } from "@/views/wiki-view"
import { NewslettersView } from "@/views/newsletters-view"
import { StudioView } from "@/views/studio-view"
import { TodayView } from "@/views/today-view"

const PREFS_KEY = "vault-agent-prefs"

function readPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") as Partial<Prefs>
    return { models: { claude: "sonnet", gemini: "auto", ...v.models }, readonly: Boolean(v.readonly) }
  } catch {
    return { models: { claude: "sonnet", gemini: "auto" }, readonly: false }
  }
}

export default function App() {
  const route = useRoute()
  const { pref, cycle } = useTheme()
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null)
  const [actions, setActions] = useState<QuickAction[]>([])
  const [status, setStatus] = useState<Status | null>(null)
  const [agents, setAgents] = useState<Record<AgentId, AgentInfo> | null>(null)
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs)
  const [loadingThread, setLoadingThread] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [changesKey, setChangesKey] = useState(0)
  const [discussing, setDiscussing] = useState(false)
  const [composing, setComposing] = useState(false)

  const refreshThreads = useCallback(() => {
    api.threads().then(setThreads, () => setThreads([]))
    setChangesKey((k) => k + 1)
  }, [])
  const agent = useAgent(refreshThreads)

  useEffect(() => {
    refreshThreads()
    api.actions().then(setActions, () => setActions([]))
    api.status().then(setStatus, () => setStatus(null))
    const loadAgents = () => api.agents().then(setAgents, () => undefined)
    loadAgents()
    // Pick up a Gemini login done in another window without a reload.
    window.addEventListener("focus", loadAgents)
    return () => window.removeEventListener("focus", loadAgents)
  }, [refreshThreads])

  const setPrefs = (p: Prefs) => {
    setPrefsState(p)
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(p))
    } catch {
      /* storage may be unavailable */
    }
  }

  // Keep the URL and the open conversation in sync.
  const routeThread = route.view === "chat" ? route.thread : undefined
  useEffect(() => {
    if (agent.thread && !routeThread && route.view === "chat" && agent.turns.length) {
      navigate({ view: "chat", thread: agent.thread }, { replace: true })
    }
  }, [agent.thread, routeThread, route.view, agent.turns.length])

  useEffect(() => {
    if (!routeThread || routeThread === agent.thread || agent.running) return
    setLoadingThread(true)
    agent
      .load(routeThread)
      .catch(() => navigate({ view: "chat" }, { replace: true }))
      .finally(() => setLoadingThread(false))
  }, [routeThread]) // eslint-disable-line react-hooks/exhaustive-deps

  const busy = agent.running || discussing || composing

  const newChat = () => {
    agent.reset()
    navigate({ view: "chat" })
    setDrawer(false)
  }

  const send = (text: string, opts: RunOptions) => {
    if (busy) return
    if (route.view !== "chat") navigate(agent.thread ? { view: "chat", thread: agent.thread } : { view: "chat" })
    agent.send(text, opts)
  }

  // Actions started from 今天 / 知識庫 / 關聯圖 open a fresh conversation (Claude: it edits the vault
  // and is the one with the Google connectors).
  const startFresh = (prompt: string, opts: { google?: boolean; readonly?: boolean; agent?: AgentId; army?: boolean } = {}) => {
    if (busy) return
    agent.reset()
    navigate({ view: "chat" })
    setTimeout(
      () => {
        const who = opts.agent ?? "claude"
        agent.send(prompt, { agent: who, model: prefs.models[who], readonly: Boolean(opts.readonly), google: who === "claude" && opts.google, army: who === "claude" && opts.army })
      },
      0,
    )
  }

  const sidebar = (
    <Sidebar
      route={route}
      threads={threads}
      activeThread={agent.thread}
      running={busy}
      theme={pref}
      onTheme={cycle}
      onNewChat={newChat}
      onNavigate={() => setDrawer(false)}
    />
  )

  const vaultName = status?.vault_name ?? "vault"

  const views = (
    <>
            {(route.view === "today" || route.view === "vit" || route.view === "skills") && (
              <StatusHub
                route={route}
                status={<TodayView vaultName={vaultName} busy={busy} onAsk={startFresh} />}
                brief={<DailyBrief vaultName={vaultName} />}
                body={<VitView vaultName={vaultName} busy={busy} />}
                skills={<SkillsView />}
              />
            )}
            {route.view === "newsletters" && <NewslettersView busy={busy} onAsk={startFresh} vaultName={vaultName} />}
            {route.view === "wiki" && <WikiView vaultName={vaultName} busy={busy} onAsk={startFresh} />}
            {route.view === "gates" && <GatesView />}
            {route.view === "cards" && <CardsView vaultName={vaultName} />}
            {route.view === "chess" && <ChessView />}
            {route.view === "company" && <CompanyView id={route.id} busy={busy} />}
            {route.view === "cars" && <EncyclopediaView key="car" domain="car" openTitle={route.id} />}
            {route.view === "drinks" && <EncyclopediaView key="drink" domain="drink" openTitle={route.id} />}
            {route.view === "carcompare" && <CarCompareView />}
            {route.view === "carnews" && <CarNewsView busy={busy} />}
            {route.view === "carknow" && <CarKnowledgeView vaultName={vaultName} />}
            {route.view === "drinkknow" && <HobbyKnowledgeView key="drink" domain="drink" vaultName={vaultName} />}
            {(route.view === "quant" || route.view === "paper") && <QuantView tab={route.view} busy={busy} />}
            {route.view === "lang" && <LangView vaultName={vaultName} busy={busy} />}
            {route.view === "writing" && <WritingView vaultName={vaultName} busy={busy} onAsk={startFresh} />}
            {route.view === "shop" && <ShopView />}
            {route.view === "showroom" && <ShowroomView />}
            {route.view === "shadow" && <ShadowView agents={agents} busy={busy} onAsk={startFresh} vaultName={vaultName} />}
            {(route.view === "hardknow" || route.view === "books" || route.view === "research") && (
              <ArchiveView tab={route.view === "books" ? "shelf" : route.view === "research" ? "feed" : "map"} vaultName={vaultName} busy={busy} />
            )}
            {route.view === "studio" && <StudioView vaultName={vaultName} preselect={route.note} />}
            {route.view === "compose" && <ComposeView id={route.id} vaultName={vaultName} busy={busy} onBusy={setComposing} />}
            {route.view === "chat" && (
              <ChatView
                turns={agent.turns}
                running={busy}
                loading={loadingThread}
                actions={actions}
                vaultName={vaultName}
                agents={agents}
                prefs={prefs}
                onPrefs={setPrefs}
                onSend={send}
                onStop={agent.stop}
                onReverted={(id) => {
                  agent.markReverted(id)
                  setChangesKey((k) => k + 1)
                }}
              />
            )}
            {/* Kept mounted so a running discussion survives switching pages. */}
            <div className={route.view === "discuss" ? "h-full" : "hidden"}>
              <DiscussView id={route.view === "discuss" ? route.id : undefined} agents={agents} vaultName={vaultName} onBusy={setDiscussing} />
            </div>
            {route.view === "changes" && <ChangesView sha={route.sha} refreshKey={changesKey} />}
            {(route.view === "vault" || route.view === "graph") && (
              <GraphView vaultName={vaultName} refreshKey={changesKey} onAsk={startFresh} />
            )}
    </>
  )

  const toaster = (
    <Toaster
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "!rounded-lg !border !border-line !bg-surface !text-ink !shadow-lift !font-sans",
          description: "!text-ink-muted",
        },
      }}
    />
  )

  // The 系統 theme replaces the whole layout with a holographic system interface.
  if (pref === "hud") {
    return (
      <TooltipProvider delayDuration={300}>
        <HudShell
          route={route}
          threads={threads}
          activeThread={agent.thread}
          running={busy}
          theme={pref}
          onTheme={cycle}
          onNewChat={newChat}
          onAsk={startFresh}
          vaultName={vaultName}
        >
          {views}
        </HudShell>
        {toaster}
      </TooltipProvider>
    )
  }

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
            <Button variant="ghost" size="icon-sm" onClick={() => setDrawer(true)} aria-label="開啟導覽">
              <ListIcon className="size-[18px]" />
            </Button>
            <span className="text-[14px] font-semibold">Vault Agent</span>
          </div>

          <div className="min-h-0 flex-1">{views}</div>
        </main>
      </div>

      {toaster}
    </TooltipProvider>
  )
}
