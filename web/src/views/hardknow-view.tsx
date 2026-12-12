import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CheckIcon,
  NotebookIcon,
  PlusIcon,
  ProhibitIcon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type Concept, type HardItem, type Hardknow, type Prereq } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { renderInline, renderMarkdown } from "@/lib/markdown"
import { cn } from "@/lib/utils"

type Status = "unset" | "keep" | "skip" | "all"
const STATUSES: [Status, string][] = [["unset", "待看"], ["keep", "保留"], ["skip", "略過"], ["all", "全部"]]

function socket(payload: object, on: (evt: { type: string; [k: string]: unknown }) => void): Promise<void> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/hardknow`)
    ws.onopen = () => ws.send(JSON.stringify(payload))
    ws.onmessage = (e) => on(JSON.parse(e.data))
    ws.onclose = () => resolve()
  })
}

function Inline({ text, className }: { text: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: renderInline(text) }} />
}

function PrereqChip({ p, onOpen }: { p: Prereq; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title={p.why}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-sm border px-2 text-[12.5px] transition-colors",
        p.known
          ? "border-transparent text-ink-faint line-through decoration-ink-faint/50 hover:text-ink-muted"
          : p.explained
            ? "border-line-strong bg-surface text-ink hover:bg-subtle"
            : "border-dashed border-line-strong text-ink-muted hover:border-ink-muted hover:text-ink",
      )}
    >
      {p.known && <CheckIcon className="size-3" />}
      {p.name}
    </button>
  )
}

function ItemRow({
  it,
  vaultName,
  onStatus,
  onConcept,
}: {
  it: HardItem
  vaultName: string
  onStatus: (s: HardItem["status"]) => void
  onConcept: (p: Prereq) => void
}) {
  const toggle = (s: "keep" | "skip") => onStatus(it.status === s ? "unset" : s)
  return (
    <li className={cn("py-5", it.status === "skip" && "opacity-55")}>
      <div className="flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-faint">
        <span className="font-medium text-ink-muted">{it.subject}</span>
        {it.field && <span>· {it.field}</span>}
        <span>· {it.level}</span>
        <span className="flex-1" />
        <span className="truncate">{it.source}</span>
        {it.date && <span className="tabular-nums">· {it.date.slice(0, 10).replace(/-/g, "/")}</span>}
      </div>
      <h3 className="mt-1.5 text-[16px] font-semibold leading-snug tracking-[-0.01em]">
        <Inline text={it.title_zh} />
      </h3>
      {it.title_zh !== it.title && <p className="mt-0.5 text-[12.5px] text-ink-faint">{it.title}</p>}
      <p className="mt-2 text-[14.5px] leading-relaxed text-ink">
        <Inline text={it.one_line} />
      </p>
      {it.points.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-ink-muted marker:text-ink-faint">
          {it.points.map((p, i) => (
            <li key={i}>
              <Inline text={p} />
            </li>
          ))}
        </ul>
      )}
      {it.prerequisites.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[12px] text-ink-faint">先備</span>
          {it.prerequisites.map((p) => (
            <PrereqChip key={p.name} p={p} onOpen={() => onConcept(p)} />
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-1">
        <Button size="xs" variant={it.status === "keep" ? "default" : "outline"} onClick={() => toggle("keep")} aria-pressed={it.status === "keep"}>
          <CheckIcon />
          保留
        </Button>
        <Button size="xs" variant={it.status === "skip" ? "secondary" : "ghost"} onClick={() => toggle("skip")} aria-pressed={it.status === "skip"}>
          <ProhibitIcon />
          略過
        </Button>
        <span className="flex-1" />
        {it.note && (
          <Button variant="ghost" size="xs" asChild>
            <a href={obsidianUrl(vaultName, it.note)}>
              <NotebookIcon />
              在 Obsidian 開啟
            </a>
          </Button>
        )}
        <Button variant="ghost" size="xs" asChild>
          <a href={it.url} target="_blank" rel="noreferrer">
            <ArrowSquareOutIcon />
            原文
          </a>
        </Button>
      </div>
    </li>
  )
}

/** The concept drawer: a trail of concepts, so each prerequisite can be followed further down. */
export function ConceptPanel({
  trail,
  setTrail,
  vaultName,
  onChanged,
}: {
  trail: { name: string; context: string }[]
  setTrail: (t: { name: string; context: string }[]) => void
  vaultName: string
  onChanged: () => void
}) {
  const [cache, setCache] = useState<Record<string, Concept>>({})
  const [loading, setLoading] = useState<string | null>(null)
  const inflight = useRef(new Set<string>())
  const current = trail[trail.length - 1]
  const c = current ? cache[current.name] : undefined

  useEffect(() => {
    if (!current || cache[current.name] || inflight.current.has(current.name)) return
    let alive = true
    const name = current.name
    api.concept(name).then(
      (hit) => alive && setCache((m) => ({ ...m, [name]: hit })),
      () => {
        if (!alive || inflight.current.has(name)) return
        inflight.current.add(name)
        setLoading(name)
        void socket({ action: "explain", name, context: current.context }, (evt) => {
          if (evt.type === "done") {
            setCache((m) => ({ ...m, [name]: evt.concept as Concept }))
            onChanged()
          } else if (evt.type === "error") toast.error(`無法解說「${name}」`, { description: String(evt.message) })
        }).then(() => {
          inflight.current.delete(name)
          setLoading((l) => (l === name ? null : l))
        })
      },
    )
    return () => {
      alive = false
    }
  }, [current, cache, onChanged])

  const open = (name: string) => setTrail([...trail, { name, context: c ? `「${c.name}」的先備概念` : "" }])

  const body = useMemo(() => {
    if (!c) return ""
    const md = c.markdown
      .replace(/^---[\s\S]*?---\s*/, "") // frontmatter
      .replace(/^# .*\n+/, "") // title (shown above)
      .replace(/^> .*\n+/, "") // one-liner (shown above)
      .replace(/## 先備概念[\s\S]*?(?=\n## |\n_|$)/, "") // shown as chips below
    return renderMarkdown(md, { math: true, links: true })
  }, [c])

  const toggleKnown = async () => {
    if (!c) return
    await api.setKnown(c.name, !c.known).catch((e: Error) => toast.error("無法儲存", { description: e.message }))
    setCache((m) => ({ ...m, [c.name]: { ...c, known: !c.known } }))
    onChanged()
  }

  if (!current) return null
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-4 py-3 pr-12">
        {trail.length > 1 && (
          <Button variant="ghost" size="icon-sm" onClick={() => setTrail(trail.slice(0, -1))} aria-label="上一個概念">
            <ArrowLeftIcon />
          </Button>
        )}
        <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-[12.5px] text-ink-faint">
          {trail.map((t, i) => (
            <span key={i} className="flex min-w-0 items-center gap-1">
              {i > 0 && <span>›</span>}
              <button
                type="button"
                onClick={() => setTrail(trail.slice(0, i + 1))}
                className={cn("truncate hover:text-ink", i === trail.length - 1 && "text-ink-muted")}
              >
                {t.name}
              </button>
            </span>
          ))}
        </nav>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <SheetTitle className="text-[20px] font-semibold tracking-[-0.02em]">{current.name}</SheetTitle>
        {!c ? (
          loading === current.name ? (
            <p className="mt-4 flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
              <ThinkingOrb state="weaving" size={20} theme="auto" />
              正在整理這個概念…<span className="text-ink-faint">約 30–60 秒</span>
            </p>
          ) : (
            <Skeleton className="mt-4 h-32 bg-subtle" />
          )
        ) : (
          <div className="rise-in">
            {c.english && <p className="mt-0.5 text-[13px] text-ink-faint">{c.english}</p>}
            {c.one_line && (
              <p className="mt-3 text-[15px] leading-relaxed text-ink">
                <Inline text={c.one_line} />
              </p>
            )}
            <div
              className="prose-agent mt-4 text-[14px]"
              dangerouslySetInnerHTML={{ __html: body }}
              onClick={(e) => {
                const a = (e.target as HTMLElement).closest("a[data-concept]")
                if (a) {
                  e.preventDefault()
                  open(a.getAttribute("data-concept")!)
                }
              }}
            />
            {c.prerequisites.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="text-[12.5px] font-medium text-ink-muted">要先懂</p>
                <ul className="mt-2 space-y-2">
                  {c.prerequisites.map((p) => (
                    <li key={p.name} className="flex items-baseline gap-2">
                      <button type="button" onClick={() => open(p.name)} className="shrink-0 text-[13.5px] font-medium text-ink underline decoration-line-strong underline-offset-[3px] hover:decoration-ink">
                        {p.name}
                      </button>
                      <span className="text-[12.5px] leading-relaxed text-ink-muted">{p.why}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {c && (
        <div className="flex shrink-0 gap-1 border-t border-line px-4 py-3">
          <Button size="sm" variant={c.known ? "secondary" : "default"} onClick={toggleKnown}>
            <CheckCircleIcon />
            {c.known ? "已標記為懂了" : "我懂了"}
          </Button>
          <span className="flex-1" />
          <Button size="sm" variant="ghost" asChild>
            <a href={obsidianUrl(vaultName, c.note)}>
              <NotebookIcon />
              在 Obsidian 開啟
            </a>
          </Button>
        </div>
      )}
    </div>
  )
}

export function HardknowView({ vaultName, busy }: { vaultName: string; busy: boolean }) {
  const [d, setD] = useState<Hardknow | null>(null)
  const [subject, setSubject] = useState("all")
  const [level, setLevel] = useState("all")
  const [status, setStatus] = useState<Status>("unset")
  const [working, setWorking] = useState<string | null>(null)
  const [url, setUrl] = useState("")
  const [trail, setTrail] = useState<{ name: string; context: string }[]>([])

  const load = useCallback(() => api.hardknow().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])

  const refresh = () => {
    setWorking("正在讀取來源")
    void socket({ action: "refresh" }, (evt) => {
      if (evt.type === "log") setWorking(String(evt.text))
      else if (evt.type === "done") {
        const errs = (evt.errors as string[]) ?? []
        toast.success(evt.added ? `新增 ${evt.added} 篇` : "沒有新文章", errs.length ? { description: errs.join("\n") } : undefined)
        load()
      } else if (evt.type === "error") toast.error("無法更新", { description: String(evt.message) })
    }).then(() => {
      setWorking(null)
      load()
    })
  }

  const add = () => {
    const u = url.trim()
    if (!u) return
    setWorking("正在讀取並整理這篇")
    void socket({ action: "add", url: u }, (evt) => {
      if (evt.type === "done") {
        setUrl("")
        setStatus("unset")
        toast.success("已加入")
      } else if (evt.type === "error") toast.error("無法加入", { description: String(evt.message) })
    }).then(() => {
      setWorking(null)
      load()
    })
  }

  const change = async (it: HardItem, s: HardItem["status"]) => {
    setD((prev) => prev && { ...prev, items: prev.items.map((x) => (x.id === it.id ? { ...x, status: s } : x)) })
    try {
      const saved = await api.setHardStatus(it.id, s)
      if (s === "keep" && saved.note && !it.note) toast.success("已存到知識庫", { description: saved.note })
      load()
    } catch (e) {
      toast.error("無法儲存", { description: (e as Error).message })
      load()
    }
  }

  const items = useMemo(
    () => [...(d?.items ?? [])].sort((a, b) => (b.date || b.added).localeCompare(a.date || a.added)),
    [d],
  )
  const bySubject = items.filter((i) => subject === "all" || i.subject === subject)
  const shown = bySubject.filter((i) => (level === "all" || i.level === level) && (status === "all" || i.status === status))
  const count = (s: string) => items.filter((i) => s === "all" || i.subject === s).length
  const statusCount = (s: Status) => bySubject.filter((i) => s === "all" || i.status === s).length

  const tab = (active: boolean) =>
    cn("h-7 rounded-sm px-2.5 text-[13px] transition-colors", active ? "bg-subtle text-ink" : "text-ink-muted hover:text-ink")

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[720px] px-6 py-10 lg:py-14">
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">硬知識</h1>
            <p className="mt-1 text-[13px] text-ink-muted">
              數學、物理、化學、生物的前沿動態
              {d?.checked && ` · 更新於 ${timeAgo(d.checked)}`}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={refresh} disabled={Boolean(working) || busy}>
            <ArrowClockwiseIcon className={cn(working && "animate-spin")} />
            重新整理
          </Button>
        </header>

        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="貼上文章網址或 arXiv 編號（例如 2401.12345）"
            className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-[13.5px] placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
          />
          <Button size="sm" variant="ghost" type="submit" disabled={!url.trim() || Boolean(working) || busy}>
            <PlusIcon />
            加入
          </Button>
        </form>

        {working && (
          <p className="rise-in mt-5 flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
            <ThinkingOrb state="searching" size={20} theme="auto" />
            {working}…<span className="text-ink-faint">每 4 篇約 1 分鐘</span>
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-1">
          {["all", ...(d?.subjects ?? [])].map((s) =>
            s === "all" || count(s) ? (
              <button key={s} type="button" onClick={() => setSubject(s)} aria-pressed={subject === s} className={tab(subject === s)}>
                {s === "all" ? "全部" : s} <span className="text-ink-faint tabular-nums">{count(s)}</span>
              </button>
            ) : null,
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {STATUSES.map(([key, label]) => (
            <button key={key} type="button" onClick={() => setStatus(key)} aria-pressed={status === key} className={tab(status === key)}>
              {label} <span className="text-ink-faint tabular-nums">{statusCount(key)}</span>
            </button>
          ))}
          <span className="mx-1 h-4 w-px bg-line" />
          {["all", ...(d?.levels ?? [])].map((l) => (
            <button key={l} type="button" onClick={() => setLevel(l)} aria-pressed={level === l} className={tab(level === l)}>
              {l === "all" ? "所有程度" : l}
            </button>
          ))}
        </div>

        <section className="mt-2">
          {!d ? (
            <Skeleton className="mt-4 h-40 bg-subtle" />
          ) : shown.length ? (
            <ul className="divide-y divide-line">
              {shown.map((it) => (
                <ItemRow
                  key={it.id}
                  it={it}
                  vaultName={vaultName}
                  onStatus={(s) => change(it, s)}
                  onConcept={(p) => setTrail([{ name: p.name, context: `在讀〈${it.title_zh}〉：${p.why}` }])}
                />
              ))}
            </ul>
          ) : (
            !working && (
              <p className="mt-6 text-[14px] leading-relaxed text-ink-faint">
                {d.items.length
                  ? "這個分類沒有文章。"
                  : `按「重新整理」從 ${d.feeds.length} 個來源（Quanta、APS Physics、Annual Reviews）抓最新的文章，AI 會整理重點和先備知識。`}
              </p>
            )
          )}
        </section>

        {d && d.items.length > 0 && (
          <p className="mt-10 text-[12.5px] leading-relaxed text-ink-faint">
            點「先備」裡的概念看解說，解說裡的概念可以一路往下點。實線是已解說過的，刪除線是你標記懂了的。按「保留」會存到 AI/來源摘要/硬知識。
          </p>
        )}
      </div>

      <Sheet open={trail.length > 0} onOpenChange={(o) => !o && setTrail([])}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-[520px]">
          <ConceptPanel trail={trail} setTrail={setTrail} vaultName={vaultName} onChanged={load} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
