import { useEffect, useMemo, useState } from "react"
import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  BrainIcon,
  CardsIcon,
  CheckIcon,
  FileTextIcon,
  MagnifyingGlassIcon,
  MicrophoneStageIcon,
  NewspaperIcon,
  PresentationChartIcon,
  SparkleIcon,
  WarningCircleIcon,
  type Icon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type GraphNode, type NlmJob, type NlmKind } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"

const KINDS: { id: NlmKind; label: string; hint: string; icon: Icon; time: string }[] = [
  { id: "audio", label: "Podcast", hint: "兩位主持人對談的音訊導覽", icon: MicrophoneStageIcon, time: "10–20 分鐘" },
  { id: "study-guide", label: "學習指南", hint: "重點、名詞解釋、自我測驗", icon: FileTextIcon, time: "5–15 分鐘" },
  { id: "briefing", label: "重點簡報文件", hint: "給忙碌讀者的摘要報告", icon: NewspaperIcon, time: "5–15 分鐘" },
  { id: "mind-map", label: "心智圖", hint: "主題與子題的階層結構", icon: BrainIcon, time: "約 1 分鐘" },
  { id: "slides", label: "簡報", hint: "可下載的投影片 PDF", icon: PresentationChartIcon, time: "15–40 分鐘" },
  { id: "flashcards", label: "記憶卡", hint: "問答形式的複習卡片", icon: CardsIcon, time: "5–15 分鐘" },
]

const STEP_LABEL: Record<NlmJob["status"], string> = {
  queued: "排隊中",
  creating: "建立筆記本",
  uploading: "上傳筆記",
  processing: "NotebookLM 閱讀中",
  generating: "生成中",
  downloading: "下載中",
  done: "完成",
  error: "失敗",
}

const RUNNING = (s: NlmJob["status"]) => s !== "done" && s !== "error"

function JobRow({ job, vaultName }: { job: NlmJob; vaultName: string }) {
  const kind = KINDS.find((k) => k.id === job.kind)
  const Glyph = kind?.icon ?? SparkleIcon
  const last = job.log?.[job.log.length - 1]
  return (
    <li className="rise-in border-b border-line py-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-subtle text-ink-muted">
          {RUNNING(job.status) ? <ThinkingOrb state="weaving" size={20} theme="auto" /> : <Glyph className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="min-w-0 truncate text-[14px] font-medium">{job.title}</span>
            <span className="shrink-0 text-[12px] text-ink-faint">{kind?.label}</span>
          </div>
          <div className={cn("mt-0.5 text-[12.5px]", job.status === "error" ? "text-negative" : job.status === "done" ? "text-positive" : "text-ink-muted")}>
            {job.status === "error" ? job.error : RUNNING(job.status) ? last?.text ?? STEP_LABEL[job.status] : `完成 · ${timeAgo(job.updated ?? job.created)}`}
          </div>
          <div className="mt-0.5 text-[12px] text-ink-faint">{job.notes.length} 篇筆記</div>
          {(job.note || job.notebook_url) && (
            <div className="mt-2 flex flex-wrap gap-1">
              {job.note && (
                <Button variant="outline" size="xs" asChild>
                  <a href={obsidianUrl(vaultName, job.note)}>
                    <ArrowSquareOutIcon />
                    在 Obsidian 開啟
                  </a>
                </Button>
              )}
              {job.notebook_url && (
                <Button variant="ghost" size="xs" asChild>
                  <a href={job.notebook_url} target="_blank" rel="noreferrer">
                    在 NotebookLM 開啟
                  </a>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

export function StudioView({ vaultName, preselect }: { vaultName: string; preselect?: string }) {
  const [status, setStatus] = useState<{ ok: boolean; message: string | null } | null>(null)
  const [notes, setNotes] = useState<GraphNode[] | null>(null)
  const [jobs, setJobs] = useState<NlmJob[] | null>(null)
  const [picked, setPicked] = useState<string[]>(preselect ? [preselect] : [])
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<NlmKind>("audio")
  const [title, setTitle] = useState("")
  const [instructions, setInstructions] = useState("")
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    api.nlmStatus().then(setStatus, () => setStatus({ ok: false, message: "無法連線到後端" }))
    api.graph().then((g) => setNotes(g.nodes.filter((n) => !n.ghost && !n.system)), () => setNotes([]))
    api.nlmJobs().then(setJobs, () => setJobs([]))
  }, [])
  useEffect(() => {
    if (preselect) setPicked((p) => (p.includes(preselect) ? p : [...p, preselect]))
  }, [preselect])

  // Poll while something is generating.
  const anyRunning = jobs?.some((j) => RUNNING(j.status))
  useEffect(() => {
    if (!anyRunning) return
    const t = setInterval(() => api.nlmJobs().then(setJobs, () => undefined), 4000)
    return () => clearInterval(t)
  }, [anyRunning])

  const folders = useMemo(() => [...new Set((notes ?? []).map((n) => n.folder))].sort(), [notes])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = notes ?? []
    return q ? list.filter((n) => n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))) : list
  }, [notes, query])

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const pickFolder = (f: string) => {
    const ids = (notes ?? []).filter((n) => n.folder === f).map((n) => n.id)
    setPicked((p) => [...new Set([...p, ...ids])])
  }

  const start = async () => {
    setStarting(true)
    try {
      const job = await api.nlmStart({ title: title.trim() || (notes?.find((n) => n.id === picked[0])?.title ?? ""), notes: picked, kind, instructions })
      setJobs((j) => [job, ...(j ?? [])])
      toast.success("已開始", { description: "可以先去做別的事，完成後會出現在右邊。" })
      setInstructions("")
    } catch (e) {
      toast.error("無法開始", { description: (e as Error).message })
    } finally {
      setStarting(false)
    }
  }

  const k = KINDS.find((x) => x.id === kind)!

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1100px] gap-x-10 gap-y-8 px-5 py-8 lg:grid-cols-[1.4fr_1fr] lg:px-10 lg:py-10">
        <div className="min-w-0">
          <a href={href({ view: "vault" })} className="mb-3 inline-flex items-center gap-1 text-[13px] text-ink-muted hover:text-ink">
            <ArrowLeftIcon className="size-3.5" />
            知識庫
          </a>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">NotebookLM</h1>
          <p className="mt-1.5 max-w-[56ch] text-[14px] leading-relaxed text-ink-muted">
            挑幾篇筆記，交給 Google NotebookLM 做成 Podcast、學習指南或簡報。完成後會自動存回知識庫。
          </p>

          {status && !status.ok && (
            <div className="rise-in mt-5 flex gap-2.5 rounded-lg bg-caution-soft px-4 py-3 text-[13.5px] text-caution">
              <WarningCircleIcon className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium">{status.message}</div>
                <div className="mt-1 text-[12.5px] leading-relaxed">
                  在 vault-agent 資料夾開終端機，執行 <code className="rounded bg-white/50 px-1 font-mono dark:bg-black/20">uv run notebooklm login --browser msedge --fresh</code>，在跳出的 Edge 視窗登入 Google，等 NotebookLM 首頁完全載入（看得到你的筆記本）後再關閉視窗，然後重新整理此頁。
                </div>
              </div>
            </div>
          )}

          {/* 1. Notes */}
          <h2 className="mt-8 text-[13px] font-medium">
            1. 選擇筆記 <span className="font-normal text-ink-faint">已選 {picked.length}</span>
          </h2>
          <div className="mt-2 rounded-lg border border-line bg-surface">
            <div className="relative border-b border-line">
              <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋筆記名稱或標籤"
                aria-label="搜尋筆記"
                className="h-10 w-full bg-transparent pr-3 pl-9 text-[13.5px] outline-none placeholder:text-ink-faint"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2">
              {folders.map((f) => (
                <button key={f} type="button" onClick={() => pickFolder(f)} className="rounded-sm bg-subtle px-2 py-0.5 text-[12px] text-ink-muted hover:text-ink">
                  + {f}
                </button>
              ))}
              {picked.length > 0 && (
                <button type="button" onClick={() => setPicked([])} className="ml-auto text-[12px] text-ink-faint hover:text-ink">
                  清除
                </button>
              )}
            </div>
            <ul className="max-h-64 overflow-y-auto p-1">
              {notes === null ? (
                <li className="space-y-2 p-2">{[70, 50, 60].map((w) => <Skeleton key={w} className="h-3.5 bg-subtle" style={{ width: `${w}%` }} />)}</li>
              ) : shown.length === 0 ? (
                <li className="px-3 py-4 text-[13px] text-ink-muted">沒有符合的筆記</li>
              ) : (
                shown.map((n) => {
                  const on = picked.includes(n.id)
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => toggle(n.id)} aria-pressed={on} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left hover:bg-subtle">
                        <span className={cn("flex size-4 shrink-0 items-center justify-center rounded-[4px] border", on ? "border-ink bg-ink text-canvas" : "border-line-strong")}>
                          {on && <CheckIcon weight="bold" className="size-3" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[13.5px]">{n.title}</span>
                        <span className="shrink-0 font-mono text-[11.5px] text-ink-faint">{n.folder}</span>
                      </button>
                    </li>
                  )
                })
              )}
            </ul>
          </div>

          {/* 2. Output */}
          <h2 className="mt-7 text-[13px] font-medium">2. 要做成什麼</h2>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {KINDS.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setKind(x.id)}
                aria-pressed={kind === x.id}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-lg border px-3 py-3 text-left transition-colors duration-150",
                  kind === x.id ? "border-ink bg-surface" : "border-line hover:border-line-strong",
                )}
              >
                <x.icon className="size-[18px] text-ink-muted" />
                <span className="text-[13.5px] font-medium">{x.label}</span>
                <span className="text-[12px] leading-snug text-ink-muted">{x.hint}</span>
              </button>
            ))}
          </div>

          {/* 3. Details */}
          <h2 className="mt-7 text-[13px] font-medium">3. 細節（可省略）</h2>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="標題（預設用第一篇筆記的名稱）"
            className="mt-2 h-9 w-full rounded-lg border border-line bg-surface px-3 text-[13.5px] outline-none placeholder:text-ink-faint focus:border-line-strong"
          />
          <textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder={kind === "audio" ? "例如：用輕鬆的口吻，聚焦在實際應用，給初學者聽" : "例如：聚焦在可執行的步驟"}
            className="mt-2 block w-full resize-none rounded-lg border border-line bg-surface px-3 py-2.5 text-[13.5px] leading-relaxed outline-none placeholder:text-ink-faint focus:border-line-strong"
          />

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={start} disabled={!picked.length || starting || status?.ok === false}>
              <k.icon />
              產生{k.label}
            </Button>
            <span className="text-[12.5px] text-ink-faint">約需 {k.time}，可以先去做別的事</span>
          </div>
        </div>

        <aside className="min-w-0">
          <h2 className="mb-1 text-[13px] font-medium text-ink-muted">作品</h2>
          {jobs === null ? (
            <Skeleton className="mt-3 h-20 bg-subtle" />
          ) : jobs.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-line px-4 py-5 text-[13.5px] text-ink-muted">還沒有作品。完成的 Podcast、指南和簡報會出現在這裡，也會存進知識庫的 30-Resources/NotebookLM。</p>
          ) : (
            <ul>{jobs.map((j) => <JobRow key={j.id} job={j} vaultName={vaultName} />)}</ul>
          )}
        </aside>
      </div>
    </div>
  )
}
