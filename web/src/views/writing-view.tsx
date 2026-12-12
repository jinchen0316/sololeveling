import { useCallback, useEffect, useRef, useState } from "react"
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  BookOpenTextIcon,
  EyeIcon,
  FloppyDiskIcon,
  LinkIcon,
  MagicWandIcon,
  MagnifyingGlassIcon,
  NewspaperIcon,
  NotePencilIcon,
  CardsIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import { CardEditor } from "@/components/card-editor"
import { api, gmailUrl, obsidianUrl, type Article, type Issue, type Newsletters, type ReadItem, type ReadNote, type Writing } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { renderMarkdown } from "@/lib/markdown"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

type Ask = (prompt: string, opts?: { readonly?: boolean; google?: boolean }) => void
type Insert = { text: string; n: number }
const count = (t: string) => t.replace(/\s/g, "").length
const EMPTY: Article = { path: "", title: "", folder: "30-Resources", body: "", tags: [] }
const tabCls = (on: boolean) => cn("hud-slot flex items-center gap-2 px-3 py-1.5 text-[13px]", on && "on")

// Append text at the end of a draft, on its own line.
const append = (body: string, text: string) => (body.trim() ? `${body.replace(/\s+$/, "")}\n\n${text}` : text)

/* ---------------- left: writing ---------------- */

function Diary({ d, vaultName, insert, onSaved }: { d: Writing["diary"]; vaultName: string; insert: Insert | null; onSaved: () => void }) {
  const [text, setText] = useState(d.text)
  const [state, setState] = useState<"saved" | "dirty" | "saving">("saved")
  const timer = useRef<number>(0)
  const latest = useRef(text)
  latest.current = text

  const save = useCallback(async () => {
    setState("saving")
    try {
      await api.saveDiary(latest.current)
      setState("saved")
      onSaved()
    } catch (e) {
      setState("dirty")
      toast.error("日記沒有存到", { description: (e as Error).message })
    }
  }, [onSaved])
  const change = useCallback(
    (v: string) => {
      setText(v)
      setState("dirty")
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(save, 1500)
    },
    [save],
  )
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (insert) change(append(latest.current, insert.text))
  }, [insert]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center gap-3 text-[12px] text-[rgb(219_232_255/0.55)]">
        <span className="text-[13px] text-[rgb(219_232_255/0.8)]">{d.date}</span>
        <span className="flex-1" />
        <span className="font-mono tabular-nums">{count(text)} 字</span>
        <span>{state === "saved" ? "已存檔" : state === "saving" ? "存檔中…" : "尚未存檔"}</span>
        <a href={obsidianUrl(vaultName, d.path)} className="hud-icon" title="在 Obsidian 開啟今天的筆記">
          <ArrowSquareOutIcon className="size-4" />
        </a>
      </div>
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => state === "dirty" && save()}
        placeholder="今天發生了什麼？想到什麼？"
        className="hud-input min-h-[300px] w-full flex-1 resize-none py-3 text-[15px] leading-[1.8]"
      />
      <p className="mt-2 text-[11.5px] text-[rgb(219_232_255/0.45)]">寫進今天每日筆記的「## 日記」，停止打字 1.5 秒自動存檔。日記算智力經驗。</p>
    </div>
  )
}

function Editor({ folders, vaultName, openPath, insert, onAsk, onSaved }: {
  folders: string[]
  vaultName: string
  openPath: { path: string; n: number } | null
  insert: Insert | null
  onAsk: Ask
  onSaved: () => void
}) {
  const [a, setA] = useState<Article>(EMPTY)
  const [tags, setTags] = useState("")
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!openPath) return
    if (dirty && !confirm("目前的文章還沒存檔，要放棄修改嗎？")) return
    api.article(openPath.path).then(
      (x) => {
        setA(x)
        setTags(x.tags.join(", "))
        setDirty(false)
        setPreview(false)
      },
      (e: Error) => toast.error("打不開", { description: e.message }),
    )
  }, [openPath]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!insert) return
    setA((x) => ({ ...x, body: append(x.body, insert.text) }))
    setDirty(true)
  }, [insert])

  const edit = (patch: Partial<Article>) => {
    setA((x) => ({ ...x, ...patch }))
    setDirty(true)
  }
  const fresh = () => {
    if (dirty && !confirm("目前的文章還沒存檔，要放棄修改嗎？")) return
    setA(EMPTY)
    setTags("")
    setDirty(false)
  }
  const save = async () => {
    setSaving(true)
    try {
      const x = await api.saveArticle({ ...a, tags: tags.split(/[,，]/), path: a.path || null })
      setA(x)
      setDirty(false)
      notify(a.path ? "文章已更新" : "文章已存進資料庫", x.path)
      onSaved()
    } catch (e) {
      toast.error("存不了", { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }
  const review = () =>
    onAsk(
      `讀我寫的文章「${a.path}」，當嚴格的編輯給我回饋：主旨是否清楚、論點有沒有證據、結構哪裡可以調整、哪些句子可以更精準。逐點列出，附上原句與建議。不要修改檔案。`,
      { readonly: true },
    )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center gap-1.5">
        <span className="text-[13px] text-[rgb(219_232_255/0.8)]">{a.path ? "編輯中" : "新文章"}</span>
        <span className="flex-1" />
        <span className="mr-2 font-mono text-[12px] text-[rgb(219_232_255/0.55)] tabular-nums">{count(a.body)} 字</span>
        <button type="button" onClick={fresh} className="hud-icon" title="新文章"><PlusIcon className="size-4" /></button>
        <button type="button" onClick={() => setPreview((v) => !v)} className={cn("hud-icon", preview && "!border-[rgb(94_203_255)]")} title="預覽">
          <EyeIcon className="size-4" />
        </button>
        {a.path && (
          <>
            <button type="button" onClick={review} className="hud-icon" title="請 AI 編輯挑毛病（不改檔）"><MagicWandIcon className="size-4" /></button>
            <a href={obsidianUrl(vaultName, a.path)} className="hud-icon" title="在 Obsidian 開啟"><ArrowSquareOutIcon className="size-4" /></a>
          </>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
        <input value={a.title} onChange={(e) => edit({ title: e.target.value })} placeholder="標題" className="hud-input h-10 text-[17px] font-semibold" />
        <select value={a.folder} onChange={(e) => edit({ folder: e.target.value })} disabled={Boolean(a.path)} className="hud-input h-10" title="存到哪個資料夾">
          {folders.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      {preview ? (
        <div className="prose-agent mt-2 min-h-[300px] flex-1 overflow-y-auto border border-[rgb(94_203_255/0.2)] p-4 text-[15px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(a.body, { math: true, links: true }) }} />
      ) : (
        <textarea
          value={a.body}
          onChange={(e) => edit({ body: e.target.value })}
          placeholder="開始寫。可以用 Markdown（## 小標、- 條列、[[連結]]）。右邊讀到的東西可以一鍵插入連結。"
          className="hud-input mt-2 min-h-[300px] w-full flex-1 resize-none py-3 text-[15px] leading-[1.8]"
        />
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input value={tags} onChange={(e) => { setTags(e.target.value); setDirty(true) }} placeholder="標籤，用逗號分開" className="hud-input h-8 min-w-0 flex-1" />
        <Button size="sm" onClick={save} disabled={saving || !a.title.trim()}>
          <FloppyDiskIcon />
          {saving ? "存檔中…" : a.path ? "存檔" : "存進資料庫"}
        </Button>
      </div>
    </div>
  )
}

/* ---------------- right: reading ---------------- */

function NoteReader({ path, onBack, onEdit, onInsert, vaultName }: {
  path: string
  onBack: () => void
  onEdit: (p: string) => void
  onInsert: (t: string) => void
  vaultName: string
}) {
  const [n, setN] = useState<ReadNote | null>(null)
  useEffect(() => {
    setN(null)
    api.readNote(path).then(setN, (e: Error) => toast.error("打不開", { description: e.message }))
  }, [path])
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex items-center gap-1.5">
        <button type="button" onClick={onBack} className="hud-icon" aria-label="返回"><ArrowLeftIcon className="size-4" /></button>
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{n?.title ?? "…"}</span>
        {n && (
          <>
            <button type="button" className="hud-icon" title="把這篇的連結插入左邊" onClick={() => onInsert(`[[${n.title}]]`)}><LinkIcon className="size-4" /></button>
            {n.mine && <button type="button" className="hud-icon" title="在左邊編輯這篇" onClick={() => onEdit(n.path)}><PencilSimpleIcon className="size-4" /></button>}
            {n.source && <a href={n.source} target="_blank" rel="noreferrer" className="hud-icon" title="開啟原文"><ArrowSquareOutIcon className="size-4" /></a>}
            <a href={obsidianUrl(vaultName, n.path)} className="hud-icon" title="在 Obsidian 開啟"><BookOpenTextIcon className="size-4" /></a>
          </>
        )}
      </div>
      {n ? (
        <div className="prose-agent min-h-0 flex-1 overflow-y-auto pr-1 text-[14.5px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(n.body.replace(/^#\s.+\n+/, ""), { math: true }) }} />
      ) : (
        <Skeleton className="h-40 bg-subtle" />
      )}
    </div>
  )
}

function IssueReader({ issue, onBack, onInsert }: { issue: Issue; onBack: () => void; onInsert: (t: string) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex items-center gap-1.5">
        <button type="button" onClick={onBack} className="hud-icon" aria-label="返回"><ArrowLeftIcon className="size-4" /></button>
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{issue.subject}</span>
        <button type="button" className="hud-icon" title="把這期的出處插入左邊" onClick={() => onInsert(`${issue.from}〈${issue.subject}〉${issue.date ? `（${issue.date}）` : ""}`)}>
          <LinkIcon className="size-4" />
        </button>
        <a href={issue.url ?? gmailUrl(issue.thread_id)} target="_blank" rel="noreferrer" className="hud-icon" title={issue.url ? "開啟原文" : "在 Gmail 讀全文"}>
          <ArrowSquareOutIcon className="size-4" />
        </a>
      </div>
      <p className="text-[12.5px] text-[rgb(219_232_255/0.6)]">{issue.from}{issue.date ? ` · ${issue.date}` : ""}</p>
      <p className="mt-3 text-[15px] leading-relaxed">{issue.summary}</p>
      <p className="mt-4 text-[12px] text-[rgb(219_232_255/0.45)]">這裡是 AI 寫的一句話重點；全文在{issue.url ? "原文網站" : " Gmail"}，按右上角開啟。</p>
    </div>
  )
}

function Reader({ vaultName, busy, onAsk, onEdit, onInsert }: {
  vaultName: string
  busy: boolean
  onAsk: Ask
  onEdit: (p: string) => void
  onInsert: (t: string) => void
}) {
  const [tab, setTab] = useState<"news" | "notes">("news")
  const [news, setNews] = useState<Newsletters | null>(null)
  const [from, setFrom] = useState("all")
  const [fetching, setFetching] = useState(false)
  const [items, setItems] = useState<ReadItem[] | null>(null)
  const [q, setQ] = useState("")
  const [scope, setScope] = useState<"all" | "mine" | "cards" | "ai">("mine")
  const [openNote, setOpenNote] = useState<string | null>(null)
  const [openIssue, setOpenIssue] = useState<Issue | null>(null)

  const loadNews = useCallback(() => api.newsletters().then(setNews, () => setNews(null)), [])
  useEffect(() => {
    loadNews()
  }, [loadNews])
  useEffect(() => {
    const t = window.setTimeout(() => api.readList(q, scope).then(setItems, () => setItems([])), 200)
    return () => window.clearTimeout(t)
  }, [q, scope])

  const refresh = () => {
    setFetching(true)
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/newsletters/fetch`)
    ws.onmessage = (e) => {
      const evt = JSON.parse(e.data)
      if (evt.type === "done") notify(`${evt.issues} 期電子報${evt.doc_added ? `、${evt.doc_added} 篇新日更` : ""}`)
      else if (evt.type === "error") toast.error("無法更新", { description: evt.message })
    }
    ws.onclose = () => {
      setFetching(false)
      loadNews()
    }
  }

  const issues = (news?.issues ?? []).filter((n) => from === "all" || (from === "mail" ? !n.url : n.from === from))
  const sources = ["all", "mail", ...(news?.doc_sources ?? [])]

  let body
  if (openNote) body = <NoteReader path={openNote} vaultName={vaultName} onBack={() => setOpenNote(null)} onEdit={onEdit} onInsert={onInsert} />
  else if (openIssue) body = <IssueReader issue={openIssue} onBack={() => setOpenIssue(null)} onInsert={onInsert} />
  else if (tab === "news")
    body = (
      <div className="flex h-full min-h-0 flex-col">
        <div className="mb-2 flex flex-wrap items-center gap-1">
          {sources.map((s) => (
            <button key={s} type="button" onClick={() => setFrom(s)} className={cn("h-7 px-2 text-[12px]", from === s ? "bg-[rgb(94_203_255/0.15)] text-white" : "text-[rgb(219_232_255/0.6)] hover:text-white")}>
              {s === "all" ? "全部" : s === "mail" ? "電子報" : s}
            </button>
          ))}
          <span className="flex-1" />
          {news?.digest_prompt && (
            <button type="button" className="hud-icon" title="整理本週精選" disabled={busy || fetching} onClick={() => onAsk(news.digest_prompt!, { google: true })}>
              <MagicWandIcon className="size-4" />
            </button>
          )}
          <button type="button" className="hud-icon" title="重新整理電子報" onClick={refresh} disabled={fetching || busy}>
            <ArrowClockwiseIcon className={cn("size-4", fetching && "animate-spin")} />
          </button>
          <a href={href({ view: "newsletters" })} className="sys-label ml-1 hover:text-white" title="管理訂閱來源">sources</a>
        </div>
        {fetching && (
          <p className="mb-2 flex items-center gap-2 text-[12px] text-[rgb(219_232_255/0.6)]"><ThinkingOrb state="searching" size={20} theme="auto" />正在讀取電子報… 約 1–2 分鐘</p>
        )}
        <ul className="min-h-0 flex-1 divide-y divide-[rgb(94_203_255/0.12)] overflow-y-auto pr-1">
          {issues.slice(0, 80).map((n, i) => (
            <li key={i}>
              <button type="button" onClick={() => (n.note ? setOpenNote(n.note) : setOpenIssue(n))} className="block w-full py-2.5 text-left hover:bg-[rgb(94_203_255/0.05)]">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">{n.subject}</span>
                  {n.date && <span className="shrink-0 font-mono text-[11px] text-[rgb(219_232_255/0.45)]">{n.date.slice(5).replace("-", "/")}</span>}
                </span>
                <span className="block truncate text-[11.5px] text-[rgb(219_232_255/0.5)]">{n.from} · {n.summary}</span>
              </button>
            </li>
          ))}
          {!issues.length && <li className="py-3 text-[12.5px] text-[rgb(219_232_255/0.5)]">{news ? "這裡沒有電子報。按重新整理讀取最新一期。" : "讀取中…"}</li>}
        </ul>
      </div>
    )
  else
    body = (
      <div className="flex h-full min-h-0 flex-col">
        <div className="mb-2 flex items-center gap-2">
          <span className="relative min-w-0 flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 opacity-50" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜尋標題" className="hud-input h-8 w-full pl-8" />
          </span>
          {(["mine", "cards", "ai", "all"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setScope(s)} className={cn("h-7 px-2 text-[12px]", scope === s ? "bg-[rgb(94_203_255/0.15)] text-white" : "text-[rgb(219_232_255/0.6)] hover:text-white")}>
              {s === "mine" ? "我的" : s === "cards" ? "卡片" : s === "ai" ? "AI 摘要" : "全部"}
            </button>
          ))}
        </div>
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {(items ?? []).map((x) => (
            <li key={x.path} className="flex items-center gap-1">
              <button type="button" onClick={() => setOpenNote(x.path)} className="hud-slot block min-w-0 flex-1 px-2.5 py-2 text-left">
                <span className="block truncate text-[13px]">{x.title}</span>
                <span className="block truncate text-[11px] text-[rgb(219_232_255/0.5)]">{x.folder} · {timeAgo(new Date(x.mtime * 1000).toISOString())}</span>
              </button>
              {x.mine && <button type="button" className="hud-icon shrink-0" title="在左邊編輯" onClick={() => onEdit(x.path)}><PencilSimpleIcon className="size-4" /></button>}
            </li>
          ))}
          {items && !items.length && <li className="text-[12.5px] text-[rgb(219_232_255/0.5)]">找不到符合的筆記。</li>}
        </ul>
      </div>
    )

  return (
    <Win code="READER" title="閱讀" className="flex h-full min-h-0 flex-col">
      {!openNote && !openIssue && (
        <div className="mb-3 flex gap-1.5">
          <button type="button" onClick={() => setTab("news")} className={tabCls(tab === "news")}><NewspaperIcon className="size-4" />電子報</button>
          <button type="button" onClick={() => setTab("notes")} className={tabCls(tab === "notes")}><BookOpenTextIcon className="size-4" />文章</button>
        </div>
      )}
      <div className="min-h-0 flex-1">{body}</div>
    </Win>
  )
}

/* ---------------- page ---------------- */

export function WritingView({ vaultName, busy, onAsk }: { vaultName: string; busy: boolean; onAsk: Ask }) {
  const [d, setD] = useState<Writing | null>(null)
  const [mode, setMode] = useState<"diary" | "article" | "card">("diary")
  const [openPath, setOpenPath] = useState<{ path: string; n: number } | null>(null)
  const [insert, setInsert] = useState<Insert | null>(null)
  const [openCard, setOpenCard] = useState<{ stem: string; n: number } | null>(null)
  const [cardsKey, setCardsKey] = useState(0)
  const load = useCallback(() => api.writing().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const edit = (path: string) => {
    if (path.startsWith("卡片盒/")) {
      setMode("card")
      setOpenCard({ stem: path.slice(4).replace(/\.md$/, ""), n: Date.now() })
      return
    }
    setMode("article")
    setOpenPath({ path, n: Date.now() })
  }
  const put = (text: string) => {
    setInsert({ text, n: Date.now() })
    notify(mode === "diary" ? "已插入日記" : mode === "card" ? "已加到卡片" : "已插入文章", text)
  }

  return (
    <div className="h-full overflow-y-auto lg:overflow-hidden">
      <div className="mx-auto grid h-full max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-4 px-2 py-3 sm:px-6 sm:py-4 lg:grid-cols-2">
        <Win code="WRITE" title="書寫" className="flex min-h-[560px] flex-col lg:min-h-0">
          <div className="mb-3 flex gap-1.5">
            <button type="button" onClick={() => setMode("diary")} className={tabCls(mode === "diary")}><NotePencilIcon className="size-4" />日記</button>
            <button type="button" onClick={() => setMode("article")} className={tabCls(mode === "article")}><BookOpenTextIcon className="size-4" />文章</button>
            <button type="button" onClick={() => setMode("card")} className={tabCls(mode === "card")}><CardsIcon className="size-4" />卡片</button>
          </div>
          <div className="min-h-0 flex-1">
            {/* Both stay mounted so switching tabs never loses a draft. */}
            <div className={cn("h-full", mode !== "diary" && "hidden")}>
              <Diary d={d.diary} vaultName={vaultName} insert={mode === "diary" ? insert : null} onSaved={load} />
            </div>
            <div className={cn("h-full", mode !== "article" && "hidden")}>
              <Editor folders={d.folders.filter((f) => f !== "卡片盒")} vaultName={vaultName} openPath={openPath} insert={mode === "article" ? insert : null} onAsk={onAsk} onSaved={load} />
            </div>
            <div className={cn("h-full", mode !== "card" && "hidden")}>
              <CardEditor openStem={openCard} insert={mode === "card" ? insert : null} onSaved={() => { load(); setCardsKey((k) => k + 1) }} />
            </div>
          </div>
        </Win>
        <div className="min-h-[560px] lg:min-h-0">
          <Reader key={cardsKey} vaultName={vaultName} busy={busy} onAsk={onAsk} onEdit={edit} onInsert={put} />
        </div>
      </div>
    </div>
  )
}
