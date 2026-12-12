import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowSquareOutIcon, ArrowClockwiseIcon, CheckIcon, NotebookIcon, ProhibitIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, gmailUrl, obsidianUrl, type Issue, type Newsletters, type NewsletterSource } from "@/lib/api"
import { timeAgo, toolMeta } from "@/lib/format"
import { cn } from "@/lib/utils"

type Filter = "all" | "unset" | "keep" | "skip"
const FILTERS: [Filter, string][] = [["all", "全部"], ["unset", "未決定"], ["keep", "想看"], ["skip", "不看"]]

const gmailFrom = (email: string) => `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(`from:${email}`)}`

function IssueRow({ n, onSave, vaultName }: { n: Issue; onSave: () => void; vaultName: string }) {
  return (
    <li className="group py-3">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 text-[14.5px] text-ink">
          <span className="font-medium">{n.from}</span>
          <span className="text-ink-muted"> — {n.subject}</span>
        </span>
        {n.date && <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">{n.date.slice(5).replace("-", "/")}</span>}
      </div>
      <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-muted">{n.summary}</p>
      <div className="mt-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        {n.note ? (
          <Button variant="ghost" size="xs" asChild>
            <a href={obsidianUrl(vaultName, n.note)}>
              <NotebookIcon />
              在 Obsidian 開啟
            </a>
          </Button>
        ) : (
          <Button variant="ghost" size="xs" onClick={onSave}>
            <NotebookIcon />
            存成筆記
          </Button>
        )}
        <Button variant="ghost" size="xs" asChild>
          <a href={n.url ?? gmailUrl(n.thread_id)} target="_blank" rel="noreferrer">
            <ArrowSquareOutIcon />
            {n.url ? "開啟原文" : "在 Gmail 開啟"}
          </a>
        </Button>
      </div>
    </li>
  )
}

function SourceRow({ s, onChange }: { s: NewsletterSource; onChange: (status: NewsletterSource["status"]) => void }) {
  const toggle = (status: "keep" | "skip") => onChange(s.status === status ? "unset" : status)
  return (
    <li className={cn("flex gap-4 py-3.5", s.status === "skip" && "opacity-55")}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[14.5px] font-medium">{s.name}</span>
          <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
            {s.quiet ? "這段期間沒有來信" : `${s.count} 封 · ${s.last_date.slice(5).replace("-", "/")}`}
            {s.language === "英文" && " · 英文"}
          </span>
        </div>
        {s.description && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{s.description}</p>}
        {s.subjects[0] && <p className="mt-0.5 truncate text-[12.5px] text-ink-faint">最近：{s.subjects[0]}</p>}
        {s.status === "skip" && (
          <a href={gmailFrom(s.email)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12px] text-ink-muted underline-offset-2 hover:text-ink hover:underline">
            在 Gmail 開啟，用「取消訂閱」退訂
            <ArrowSquareOutIcon className="size-3" />
          </a>
        )}
      </div>
      <div className="flex shrink-0 items-start gap-1 pt-0.5">
        <Button size="xs" variant={s.status === "keep" ? "default" : "outline"} onClick={() => toggle("keep")} aria-pressed={s.status === "keep"}>
          <CheckIcon />
          想看
        </Button>
        <Button size="xs" variant={s.status === "skip" ? "secondary" : "ghost"} onClick={() => toggle("skip")} aria-pressed={s.status === "skip"}>
          <ProhibitIcon />
          不看
        </Button>
      </div>
    </li>
  )
}

export function NewslettersView({ busy, onAsk, vaultName }: { busy: boolean; vaultName: string; onAsk: (prompt: string, opts?: { google?: boolean }) => void }) {
  const [d, setD] = useState<Newsletters | null>(null)
  const [from, setFrom] = useState("all")
  const [limit, setLimit] = useState(30)
  const [filter, setFilter] = useState<Filter>("all")
  const [scanning, setScanning] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [showSources, setShowSources] = useState(false)
  const [live, setLive] = useState("")

  const load = useCallback(() => api.newsletters().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  const keepCount = d?.sources.filter((s) => s.status === "keep").length ?? 0
  useEffect(() => {
    if (d && !keepCount) setShowSources(true)
  }, [d, keepCount])

  const fetchIssues = () => {
    setFetching(true)
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/newsletters/fetch`)
    socket.onmessage = (e) => {
      const evt = JSON.parse(e.data)
      if (evt.type === "done")
        toast.success([`${evt.issues} 期電子報`, evt.doc_added ? `${evt.doc_added} 篇新日更文章` : null].filter(Boolean).join("，"))
      else if (evt.type === "error") toast.error("無法更新", { description: evt.message })
    }
    socket.onclose = () => {
      setFetching(false)
      load()
    }
  }

  const scan = () => {
    setScanning(true)
    setLive("正在讀取 Gmail")
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/newsletters/scan`)
    socket.onmessage = (e) => {
      const evt = JSON.parse(e.data)
      if (evt.type === "tool") setLive(/Gmail/.test(evt.name) ? "正在翻閱信件" : toolMeta(evt.name).running)
      else if (evt.type === "done") toast.success(`整理出 ${evt.sources} 個電子報來源`)
      else if (evt.type === "error") toast.error("掃描失敗", { description: evt.message })
    }
    socket.onclose = () => {
      setScanning(false)
      load()
    }
  }

  const change = async (s: NewsletterSource, status: NewsletterSource["status"]) => {
    setD((prev) => prev && { ...prev, sources: prev.sources.map((x) => (x.email === s.email ? { ...x, status } : x)) })
    try {
      await api.setNewsletter(s.email, status)
      load() // refresh the digest prompt
    } catch (e) {
      toast.error("無法儲存", { description: (e as Error).message })
      load()
    }
  }

  const counts = useMemo(() => {
    const c = { all: 0, unset: 0, keep: 0, skip: 0 }
    for (const s of d?.sources ?? []) {
      c.all++
      c[s.status]++
    }
    return c
  }, [d])

  const groups = useMemo(() => {
    const shown = (d?.sources ?? []).filter((s) => filter === "all" || s.status === filter)
    return (d?.categories ?? []).map((cat) => [cat, shown.filter((s) => s.category === cat)] as const).filter(([, list]) => list.length)
  }, [d, filter])

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[720px] px-6 py-10 lg:py-14">
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">電子報</h1>
            <p className="mt-1 text-[13px] text-ink-muted">
              {keepCount ? `${keepCount} 個電子報` : "還沒選擇電子報"}
              {d?.doc_sources.length ? ` · ${d.doc_sources.length} 份日更文件` : ""}
              {d?.fetched && ` · 更新於 ${timeAgo(d.fetched)}`}
            </p>
          </div>
          {d?.digest_prompt && (
            <Button size="sm" variant="ghost" onClick={() => onAsk(d.digest_prompt!, { google: true })} disabled={busy || fetching}>
              <NotebookIcon />
              整理本週精選
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={fetchIssues} disabled={fetching || scanning || busy || (!keepCount && !d?.doc_sources.length)}>
            <ArrowClockwiseIcon className={cn(fetching && "animate-spin")} />
            重新整理
          </Button>
        </header>

        {fetching && (
          <p className="rise-in mt-5 flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
            <ThinkingOrb state="searching" size={20} theme="auto" />
            正在讀取你的電子報…<span className="text-ink-faint">約 1–2 分鐘</span>
          </p>
        )}

        <section className="mt-6">
          {!d ? (
            <Skeleton className="h-24 bg-subtle" />
          ) : d.issues.length ? (
            <>
            {d.doc_sources.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1">
                {[["all", "全部"], ["mail", "電子報"], ...d.doc_sources.map((s) => [s, s])].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setFrom(key)
                      setLimit(30)
                    }}
                    aria-pressed={from === key}
                    className={cn("h-7 rounded-sm px-2.5 text-[13px] transition-colors", from === key ? "bg-subtle text-ink" : "text-ink-muted hover:text-ink")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <ul className="divide-y divide-line">
              {d.issues
                .filter((n) => from === "all" || (from === "mail" ? !n.url : n.from === from))
                .slice(0, limit)
                .map((n, i) => (
                <IssueRow
                  key={i}
                  n={n}
                  vaultName={vaultName}
                  onSave={() =>
                    onAsk(
                      `用 Gmail 讀取 thread_id 為 ${n.thread_id} 的電子報（${n.from}：${n.subject}），整理成一篇知識筆記：核心論點、關鍵數據與例子、我可以怎麼應用、原文連結。用 create_note 存在 AI/來源摘要/電子報/，tags 用 newsletter，並用 search_notes 連結相關的既有筆記。`,
                      { google: true },
                    )
                  }
                />
              ))}
            </ul>
            {d.issues.filter((n) => from === "all" || (from === "mail" ? !n.url : n.from === from)).length > limit && (
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLimit((l) => l + 30)}>
                顯示更多
              </Button>
            )}
            </>
          ) : (
            !fetching && (
              <p className="text-[14px] text-ink-faint">
                {keepCount ? "按「重新整理」讀取最近一週的新一期。" : "先在下方「來源」挑出想看的電子報。"}
              </p>
            )
          )}
        </section>

        <div className="mt-14 flex items-center gap-2 border-t border-line pt-4">
          <button type="button" onClick={() => setShowSources((v) => !v)} className="flex-1 text-left text-[13px] font-medium text-ink-muted hover:text-ink">
            來源 {showSources ? "▾" : "▸"}
          </button>
          {showSources && (
            <Button variant="ghost" size="xs" onClick={scan} disabled={scanning || fetching || busy}>
              <ArrowClockwiseIcon className={cn(scanning && "animate-spin")} />
              {d?.scanned ? "重新掃描信箱" : "掃描信箱"}
            </Button>
          )}
        </div>

        {showSources && scanning && (
          <p className="rise-in mt-5 flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
            <ThinkingOrb state="searching" size={20} theme="auto" />
            {live}…<span className="text-ink-faint">約 3–6 分鐘，全程唯讀，可以先去做別的事</span>
          </p>
        )}

        {!showSources || !d ? null : d.sources.length === 0 ? (
          !scanning && (
            <div className="rise-in mt-8">
              <p className="text-[15px] leading-relaxed text-ink-muted">讀取最近 30 天的信件，找出你訂閱的電子報並依主題分類。不會修改或刪除任何信件。</p>
              <Button className="mt-4" onClick={scan} disabled={busy}>
                掃描信箱
              </Button>
            </div>
          )
        ) : (
          <>
            <div className="mt-7 flex flex-wrap items-center gap-1">
              {FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  aria-pressed={filter === key}
                  className={cn("h-7 rounded-sm px-2.5 text-[13px] transition-colors", filter === key ? "bg-subtle text-ink" : "text-ink-muted hover:text-ink")}
                >
                  {label} <span className="text-ink-faint tabular-nums">{counts[key]}</span>
                </button>
              ))}
            </div>

            <div className="mt-6 space-y-8">
              {groups.length === 0 ? (
                <p className="text-[13.5px] text-ink-faint">這裡沒有來源</p>
              ) : (
                groups.map(([cat, list]) => (
                  <section key={cat}>
                    <h2 className="border-b border-line pb-1.5 text-[13px] font-medium text-ink-muted">
                      {cat} <span className="text-ink-faint tabular-nums">{list.length}</span>
                    </h2>
                    <ul className="divide-y divide-line">
                      {list.map((s) => (
                        <SourceRow key={s.email} s={s} onChange={(status) => change(s, status)} />
                      ))}
                    </ul>
                  </section>
                ))
              )}
            </div>

            {d.scanned && <p className="mt-10 text-[12.5px] text-ink-faint">最近 {d.days} 天 · 掃描於 {timeAgo(d.scanned)}</p>}
          </>
        )}
      </div>
    </div>
  )
}
