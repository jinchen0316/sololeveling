import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeftIcon, ArrowSquareOutIcon, CheckIcon, FloppyDiskIcon, MagnifyingGlassPlusIcon, PlusIcon, WarningCircleIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type Framework, type Research, type ResearchItem, type ResearchSummary } from "@/lib/api"
import { timeAgo, toolMeta } from "@/lib/format"
import { renderMarkdown } from "@/lib/markdown"
import { href, navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

// ---------- step 1: topic + framework ----------

function NewDoc({ busy }: { busy: boolean }) {
  const [frameworks, setFrameworks] = useState<Framework[]>([])
  const [recent, setRecent] = useState<ResearchSummary[] | null>(null)
  const [topic, setTopic] = useState("")
  const [focus, setFocus] = useState("")
  const [framework, setFramework] = useState("overview")
  const [custom, setCustom] = useState("")
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    api.frameworks().then(setFrameworks, () => setFrameworks([]))
    api.researchList().then(setRecent, () => setRecent([]))
  }, [])

  const chosen = frameworks.find((f) => f.id === framework)
  const customSections = custom.split(/[\n,，、]/).map((s) => s.trim()).filter(Boolean)
  const canStart = topic.trim() && !creating && !busy && (framework !== "custom" || customSections.length > 0)

  const start = async () => {
    setCreating(true)
    try {
      const r = await api.createResearch({ topic: topic.trim(), framework, focus, custom_sections: framework === "custom" ? customSections : undefined })
      navigate({ view: "compose", id: r.id })
    } catch (e) {
      toast.error("無法開始", { description: (e as Error).message })
      setCreating(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[640px] px-6 py-10 lg:py-14">
        <a href={href({ view: "vault" })} className="mb-4 inline-flex items-center gap-1 text-[13px] text-ink-muted hover:text-ink">
          <ArrowLeftIcon className="size-3.5" />
          知識庫
        </a>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">新增文件</h1>
        <p className="mt-1.5 text-[14px] leading-relaxed text-ink-muted">AI 依照框架幫你蒐集資料和來源，你挑選、改寫成自己的筆記。</p>

        <label htmlFor="topic" className="mt-8 block text-[13px] font-medium">主題</label>
        <input
          id="topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && canStart && start()}
          placeholder="例如：個人知識管理的方法"
          className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-3.5 text-[15px] outline-none placeholder:text-ink-faint focus:border-line-strong"
        />

        <div className="mt-7 text-[13px] font-medium">框架</div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[...frameworks, { id: "custom", label: "自訂", hint: "自己決定段落", sections: [] } as Framework].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFramework(f.id)}
              aria-pressed={framework === f.id}
              className={cn(
                "rounded-lg border px-3 py-2.5 text-left transition-colors duration-150",
                framework === f.id ? "border-ink bg-surface" : "border-line hover:border-line-strong",
              )}
            >
              <span className="block text-[13.5px] font-medium">{f.label}</span>
              <span className="block text-[12px] text-ink-muted">{f.hint}</span>
            </button>
          ))}
        </div>
        {framework === "custom" ? (
          <textarea
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            rows={3}
            placeholder="每行一個段落，例如：背景、做法、我的看法"
            className="mt-2 block w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-[13.5px] leading-relaxed outline-none placeholder:text-ink-faint focus:border-line-strong"
          />
        ) : (
          chosen && <p className="mt-2 text-[12.5px] text-ink-faint">段落：{chosen.sections.join(" · ")}</p>
        )}

        <label htmlFor="focus" className="mt-7 block text-[13px] font-medium">
          想聚焦在 <span className="font-normal text-ink-faint">（可省略）</span>
        </label>
        <input
          id="focus"
          value={focus}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="例如：適合一個人用 Obsidian 的做法"
          className="mt-2 h-10 w-full rounded-lg border border-line bg-surface px-3.5 text-[14px] outline-none placeholder:text-ink-faint focus:border-line-strong"
        />

        <div className="mt-8 flex items-center gap-3">
          <Button size="lg" onClick={start} disabled={!canStart}>
            開始蒐集
          </Button>
          <span className="text-[12.5px] text-ink-faint">約 2–4 分鐘，全程唯讀</span>
        </div>

        {recent && recent.length > 0 && (
          <section className="mt-14">
            <h2 className="mb-2 text-[13px] font-medium text-ink-muted">最近的文件</h2>
            <ul className="divide-y divide-line">
              {recent.slice(0, 8).map((r) => (
                <li key={r.id}>
                  <a href={href({ view: "compose", id: r.id })} className="flex items-baseline gap-3 py-2.5 hover:text-ink">
                    <span className="min-w-0 flex-1 truncate text-[14px]">{r.topic}</span>
                    <span className="shrink-0 text-[12px] text-ink-faint">
                      {r.status === "saved" ? "已存進知識庫" : r.status === "researching" ? "蒐集中" : "草稿"} · {timeAgo(r.updated)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

// ---------- step 2: workbench ----------

/** Insert a bullet at the end of the "## section" block (creating the heading if missing). */
function insertUnder(draft: string, section: string, text: string): string {
  const lines = draft.split("\n")
  const start = lines.findIndex((l) => l.trim() === `## ${section}`)
  if (start < 0) return `${draft.trimEnd()}\n\n## ${section}\n\n${text}\n`
  let end = lines.findIndex((l, i) => i > start && /^#{1,2} /.test(l))
  if (end < 0) end = lines.length
  let at = end
  while (at > start + 1 && lines[at - 1].trim() === "") at--
  const before = lines.slice(0, at)
  if (at === start + 1) before.push("")
  return [...before, text, "", ...lines.slice(end)].join("\n")
}

function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return ""
  }
}

function ItemCard({ item, used, onInsert }: { item: ResearchItem; used: boolean; onInsert: () => void }) {
  return (
    <li className="group flex gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-relaxed text-ink">{item.point}</p>
        {item.detail && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{item.detail}</p>}
        {item.source_url && (
          <a href={item.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 text-[12px] text-ink-faint hover:text-ink">
            <span className="truncate">{item.source_title || domain(item.source_url)}</span>
            <ArrowSquareOutIcon className="size-3 shrink-0" />
          </a>
        )}
      </div>
      <Button
        variant={used ? "secondary" : "ghost"}
        size="icon-sm"
        onClick={onInsert}
        aria-label={used ? "已插入，再插入一次" : "插入文件"}
        title={used ? "已插入（再按一次會重複插入）" : "插入右邊的文件"}
        className={cn("shrink-0", !used && "border border-line")}
      >
        {used ? <CheckIcon /> : <PlusIcon />}
      </Button>
    </li>
  )
}

function SaveDialog({ open, onOpenChange, r, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; r: Research; onSaved: (path: string) => void }) {
  const [title, setTitle] = useState(r.topic)
  const [folders, setFolders] = useState<string[]>([])
  const [folder, setFolder] = useState("30-Resources")
  const [tags, setTags] = useState("")
  const [withSources, setWithSources] = useState(true)
  const [withRelated, setWithRelated] = useState(true)
  const [saving, setSaving] = useState(false)
  const usedSources = useMemo(() => {
    const ids = new Set(r.used)
    return new Set(r.sections.flatMap((s) => s.items).filter((i) => ids.has(i.id) && i.source_url).map((i) => i.source_url)).size
  }, [r])

  useEffect(() => {
    if (open) api.folders().then((f) => {
      setFolders(f)
      if (!f.includes("30-Resources")) setFolder(f[0] ?? "00-Inbox")
    }, () => undefined)
  }, [open])

  const save = async () => {
    setSaving(true)
    try {
      // Flush the latest edits first; autosave may still be waiting on its debounce.
      await api.saveDraft(r.id, r.draft, r.used)
      const { path } = await api.saveResearchNote(r.id, {
        title,
        folder,
        tags: tags.split(/[,，\s]+/).map((t) => t.replace(/^#/, "")).filter(Boolean),
        with_sources: withSources,
        with_related: withRelated,
      })
      onSaved(path)
      onOpenChange(false)
    } catch (e) {
      toast.error("無法存檔", { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const field = "mt-1.5 h-9 w-full rounded-md border border-line bg-canvas px-3 text-[14px] outline-none focus:border-line-strong"
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>存進知識庫</AlertDialogTitle>
        </AlertDialogHeader>
        <div className="space-y-4 text-[13px]">
          <label className="block">
            標題
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
          </label>
          <label className="block">
            資料夾
            <select value={folder} onChange={(e) => setFolder(e.target.value)} className={field}>
              {(folders.length ? folders : ["00-Inbox", "30-Resources"]).map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="block">
            標籤 <span className="text-ink-faint">（用逗號或空白分隔）</span>
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="例如：pkm, obsidian" className={field} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={withSources} onChange={(e) => setWithSources(e.target.checked)} className="accent-[var(--ink)]" />
            附上參考資料（你用到的 {usedSources} 個來源）
          </label>
          {r.related_notes.length > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={withRelated} onChange={(e) => setWithRelated(e.target.checked)} className="accent-[var(--ink)]" />
              連結相關筆記（{r.related_notes.length} 篇）
            </label>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <Button onClick={save} disabled={saving || !title.trim()}>
            存檔
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function Workbench({ id, vaultName, onBusy }: { id: string; vaultName: string; onBusy: (b: boolean) => void }) {
  const [r, setR] = useState<Research | null>(null)
  const [draft, setDraft] = useState("")
  const [used, setUsed] = useState<string[]>([])
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty">("saved")
  const [gathering, setGathering] = useState<string | null>(null) // null | "all" | section title
  const [live, setLive] = useState("")
  const [preview, setPreview] = useState(false)
  const [tab, setTab] = useState<"material" | "doc">("material")
  const [saveOpen, setSaveOpen] = useState(false)
  const started = useRef(false)

  const gather = useCallback(
    (section?: string) => {
      setGathering(section ?? "all")
      setLive("正在準備")
      onBusy(true)
      const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/research`)
      socket.onopen = () => socket.send(JSON.stringify({ id, section }))
      socket.onmessage = (e) => {
        const evt = JSON.parse(e.data)
        if (evt.type === "started") setLive(evt.agent === "gemini" ? "Gemini 正在搜尋" : "Claude 正在搜尋")
        else if (evt.type === "tool") setLive(toolMeta(evt.name).running)
        else if (evt.type === "done") {
          setR((prev) => (prev ? { ...evt.research, draft: prev.draft, used: prev.used } : evt.research))
          if (evt.research.error) toast.error("蒐集時發生問題", { description: evt.research.error })
        } else if (evt.type === "error") toast.error("無法蒐集", { description: evt.message })
      }
      socket.onclose = () => {
        setGathering(null)
        onBusy(false)
        // Pick up the saved result even if the socket dropped mid-run.
        api.research(id).then((fresh) => setR((prev) => (prev ? { ...fresh, draft: prev.draft, used: prev.used } : fresh)), () => undefined)
      }
    },
    [id, onBusy],
  )

  useEffect(() => {
    started.current = false
    api.research(id).then(
      (res) => {
        setR(res)
        setDraft(res.draft)
        setUsed(res.used ?? [])
        if (res.status === "new" && !started.current) {
          started.current = true
          gather()
        }
      },
      () => navigate({ view: "compose" }, { replace: true }),
    )
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave the draft shortly after typing stops.
  useEffect(() => {
    if (!r || (draft === r.draft && used.join() === (r.used ?? []).join())) return
    setSaveState("dirty")
    const t = setTimeout(async () => {
      setSaveState("saving")
      try {
        await api.saveDraft(id, draft, used)
        setR((prev) => (prev ? { ...prev, draft, used } : prev))
        setSaveState("saved")
      } catch {
        setSaveState("dirty")
      }
    }, 700)
    return () => clearTimeout(t)
  }, [draft, used, id, r])

  if (!r) {
    return (
      <div className="mx-auto max-w-[720px] space-y-3 px-6 py-12">
        <Skeleton className="h-6 w-1/2 bg-subtle" />
        <Skeleton className="h-40 bg-subtle" />
      </div>
    )
  }

  const insert = (section: string, item: ResearchItem) => {
    const text = `- ${item.point}${item.detail ? `——${item.detail}` : ""}`
    setDraft((d) => insertUnder(d, section, text))
    setUsed((u) => (u.includes(item.id) ? u : [...u, item.id]))
    setTab("doc")
  }

  const total = r.sections.reduce((n, s) => n + s.items.length, 0)
  const chars = draft.replace(/\s/g, "").length
  const first = gathering === "all" && total === 0

  const materials = (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 lg:px-6">
      {gathering && (
        <p className="sticky top-0 z-10 flex items-center gap-2.5 bg-canvas py-3 text-[13px] text-ink-muted" aria-live="polite">
          <ThinkingOrb state="searching" size={20} theme="auto" />
          {live}…{gathering !== "all" && <span className="text-ink-faint">（{gathering}）</span>}
          {first && <span className="text-ink-faint">· 約 2–4 分鐘</span>}
        </p>
      )}
      {r.status === "error" && !gathering && (
        <div className="mt-3 flex gap-2 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13px] text-negative">
          <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            {r.error}
            <Button variant="ghost" size="xs" className="ml-2 text-negative" onClick={() => gather()}>重試</Button>
          </div>
        </div>
      )}
      {r.summary && <p className="mt-3 text-[13.5px] leading-relaxed text-ink-muted">{r.summary}</p>}
      {r.sections.map((s) => (
        <section key={s.title} className="mt-6">
          <div className="flex items-center gap-2 border-b border-line pb-1.5">
            <h3 className="flex-1 text-[13.5px] font-semibold">{s.title}</h3>
            {total > 0 && (
              <Button variant="ghost" size="xs" onClick={() => gather(s.title)} disabled={Boolean(gathering)}>
                <MagnifyingGlassPlusIcon />
                再找一些
              </Button>
            )}
          </div>
          {first ? (
            <div className="space-y-2 py-3">
              <Skeleton className="h-4 w-11/12 bg-subtle" />
              <Skeleton className="h-4 w-4/5 bg-subtle" />
            </div>
          ) : s.items.length === 0 ? (
            <p className="py-3 text-[13px] text-ink-faint">還沒有資料</p>
          ) : (
            <ul className="divide-y divide-line">
              {s.items.map((it) => (
                <ItemCard key={it.id} item={it} used={used.includes(it.id)} onInsert={() => insert(s.title, it)} />
              ))}
            </ul>
          )}
        </section>
      ))}
      {r.related_notes.length > 0 && (
        <section className="mt-8">
          <h3 className="border-b border-line pb-1.5 text-[13.5px] font-semibold">你的相關筆記</h3>
          <ul className="py-2">
            {r.related_notes.map((p) => (
              <li key={p}>
                <a href={obsidianUrl(vaultName, p)} className="flex items-center gap-1.5 py-1 text-[13.5px] text-ink-muted hover:text-ink">
                  {p.split("/").pop()?.replace(/\.md$/, "")}
                  <ArrowSquareOutIcon className="size-3" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )

  const doc = (
    <div className="flex min-h-0 flex-1 flex-col border-line lg:border-l">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-5 text-[12.5px] text-ink-faint">
        <div className="inline-flex rounded-sm border border-line p-0.5" role="tablist">
          {[["編輯", false], ["預覽", true]].map(([label, value]) => (
            <button
              key={String(label)}
              type="button"
              role="tab"
              aria-selected={preview === value}
              onClick={() => setPreview(value as boolean)}
              className={cn("h-6 rounded-[4px] px-2.5", preview === value ? "bg-subtle text-ink" : "hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <span className="tabular-nums">{chars} 字</span>
        <span>· {saveState === "saved" ? "已存草稿" : saveState === "saving" ? "儲存中…" : "編輯中"}</span>
      </div>
      {preview ? (
        <div className="prose-agent min-h-0 flex-1 overflow-y-auto px-6 py-5" dangerouslySetInnerHTML={{ __html: renderMarkdown(draft) }} />
      ) : (
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          aria-label="你的文件"
          className="min-h-0 flex-1 resize-none bg-surface px-6 py-5 text-[15px] leading-[1.8] text-ink outline-none"
        />
      )}
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-2 lg:px-6">
        <Button variant="ghost" size="icon-sm" asChild aria-label="返回">
          <a href={href({ view: "compose" })}>
            <ArrowLeftIcon />
          </a>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{r.topic}</h1>
          <p className="text-[12px] text-ink-faint">
            {r.framework.label}
            {total > 0 && ` · ${total} 則素材 · 已用 ${used.length} 則`}
          </p>
        </div>
        {r.note ? (
          <Button variant="outline" size="sm" asChild>
            <a href={obsidianUrl(vaultName, r.note)}>
              <ArrowSquareOutIcon />
              在 Obsidian 開啟
            </a>
          </Button>
        ) : (
          <Button size="sm" onClick={() => setSaveOpen(true)} disabled={chars < 10 || Boolean(gathering)}>
            <FloppyDiskIcon />
            存進知識庫
          </Button>
        )}
      </header>

      {/* Narrow screens: one pane at a time */}
      <div className="flex shrink-0 gap-1 border-b border-line px-4 py-1.5 lg:hidden" role="tablist">
        {(["material", "doc"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn("h-7 rounded-sm px-3 text-[13px]", tab === t ? "bg-subtle text-ink" : "text-ink-muted")}
          >
            {t === "material" ? `素材 ${total || ""}` : "你的文件"}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cn("min-h-0 flex-col", tab === "material" ? "flex" : "hidden lg:flex")}>{materials}</div>
        <div className={cn("min-h-0 flex-col", tab === "doc" ? "flex" : "hidden lg:flex")}>{doc}</div>
      </div>

      <SaveDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        r={{ ...r, draft, used }}
        onSaved={(path) => {
          setR((prev) => (prev ? { ...prev, note: path, status: "saved" } : prev))
          toast.success("已存進知識庫", {
            description: path,
            action: { label: "開啟", onClick: () => (window.location.href = obsidianUrl(vaultName, path)) },
          })
        }}
      />
    </div>
  )
}

export function ComposeView({ id, vaultName, busy, onBusy }: { id?: string; vaultName: string; busy: boolean; onBusy: (b: boolean) => void }) {
  return id ? <Workbench key={id} id={id} vaultName={vaultName} onBusy={onBusy} /> : <NewDoc busy={busy} />
}
