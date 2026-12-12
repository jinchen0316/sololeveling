import { useCallback, useEffect, useMemo, useState } from "react"
import { ArrowRightIcon, BookOpenTextIcon, GraphIcon, StethoscopeIcon, WarningIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { ChangeReceipt } from "@/components/change-receipt"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type ChangeSet, type Wiki, type WikiIngest } from "@/lib/api"
import { timeAgo, toolMeta } from "@/lib/format"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { ConceptPanel } from "@/views/hardknow-view"

type Ask = (prompt: string, opts?: { readonly?: boolean }) => void
const COUNT_LABEL: [string, string][] = [["主題", "主題"], ["概念", "概念"], ["人物與組織", "人物與組織"], ["筆記", "筆記"]]

function socket(payload: object, on: (evt: { type: string; [k: string]: unknown }) => void): Promise<void> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/wiki`)
    ws.onopen = () => ws.send(JSON.stringify(payload))
    ws.onmessage = (e) => on(JSON.parse(e.data))
    ws.onclose = () => resolve()
  })
}

const stem = (p: string) => p.split("/").pop()!.replace(/\.md$/, "")

function H2({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 border-b border-line pb-1.5">
      <h2 className="flex-1 text-[13px] font-medium text-ink-muted">{children}</h2>
      {aside}
    </div>
  )
}

function PageLinks({ paths, vaultName }: { paths: string[]; vaultName: string }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {paths.map((p) => (
        <a key={p} href={obsidianUrl(vaultName, p)} className="rounded-sm bg-subtle px-1.5 py-0.5 text-[12.5px] text-ink hover:bg-line">
          {stem(p)}
        </a>
      ))}
    </span>
  )
}

function IngestResult({ r, changes, vaultName, onAsk, query, onReverted }: {
  r: WikiIngest
  changes: ChangeSet | null
  vaultName: string
  onAsk: Ask
  query: string
  onReverted: () => void
}) {
  return (
    <div className="rise-in mt-4 rounded-lg border border-line p-4">
      <p className="text-[12.5px] text-ink-faint">剛收錄〈{stem(r.path)}〉</p>
      <p className="mt-1 text-[14.5px] leading-relaxed">{r.summary}</p>
      {r.created.length > 0 && (
        <p className="mt-3 text-[13px] text-ink-muted">
          新建 <PageLinks paths={r.created} vaultName={vaultName} />
        </p>
      )}
      {r.updated.length > 0 && (
        <p className="mt-1.5 text-[13px] text-ink-muted">
          更新 <PageLinks paths={r.updated} vaultName={vaultName} />
        </p>
      )}
      {r.conflicts.length > 0 && (
        <ul className="mt-3 space-y-1">
          {r.conflicts.map((c, i) => (
            <li key={i} className="flex gap-1.5 text-[13px] text-caution">
              <WarningIcon className="mt-0.5 size-3.5 shrink-0" />
              {c}
            </li>
          ))}
        </ul>
      )}
      {r.questions.length > 0 && (
        <div className="mt-3 space-y-1">
          {r.questions.map((q, i) => (
            <button key={i} type="button" onClick={() => onAsk(query.replace("{question}", q), { readonly: true })}
              className="flex w-full items-start gap-1.5 text-left text-[13px] text-ink-muted hover:text-ink">
              <ArrowRightIcon className="mt-0.5 size-3.5 shrink-0" />
              {q}
            </button>
          ))}
        </div>
      )}
      {changes && changes.files.length > 0 && <ChangeReceipt changes={changes} vaultName={vaultName} onReverted={onReverted} />}
    </div>
  )
}

export function WikiView({ vaultName, busy, onAsk }: { vaultName: string; busy: boolean; onAsk: Ask }) {
  const [d, setD] = useState<Wiki | null>(null)
  const [question, setQuestion] = useState("")
  const [kind, setKind] = useState("全部")
  const [showDone, setShowDone] = useState(false)
  const [limit, setLimit] = useState(12)
  const [working, setWorking] = useState<{ path: string; live: string } | null>(null)
  const [last, setLast] = useState<{ r: WikiIngest; changes: ChangeSet | null } | null>(null)
  const [linting, setLinting] = useState(false)
  const [trail, setTrail] = useState<{ name: string; context: string }[]>([])

  const load = useCallback(() => api.wiki().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])

  const ingest = (path: string) => {
    setWorking({ path, live: "讀取來源" })
    setLast(null)
    void socket({ action: "ingest", path }, (evt) => {
      if (evt.type === "tool") setWorking({ path, live: toolMeta(String(evt.name)).running })
      else if (evt.type === "done") setLast({ r: evt.result as WikiIngest, changes: (evt.changes as ChangeSet) ?? null })
      else if (evt.type === "error") toast.error("收錄失敗", { description: String(evt.message) })
    }).then(() => {
      setWorking(null)
      load()
    })
  }

  const lint = () => {
    setLinting(true)
    void socket({ action: "lint" }, (evt) => {
      if (evt.type === "done") toast.success("健檢完成")
      else if (evt.type === "error") toast.error("健檢失敗", { description: String(evt.message) })
    }).then(() => {
      setLinting(false)
      load()
    })
  }

  const list = useMemo(
    () => (d?.candidates ?? []).filter((c) => (kind === "全部" || c.kind === kind) && Boolean(c.ingested) === showDone),
    [d, kind, showDone],
  )
  // "我的筆記" first, then each AI source in the order they appear.
  const kinds = useMemo(() => ["全部", ...new Set(["我的筆記", ...(d?.candidates ?? []).map((c) => c.kind)])], [d])
  const pending = (d?.candidates ?? []).filter((c) => !c.ingested).length
  const done = (d?.candidates ?? []).length - pending
  const tab = (active: boolean) =>
    cn("h-7 rounded-sm px-2.5 text-[13px] transition-colors", active ? "bg-subtle text-ink" : "text-ink-muted hover:text-ink")
  const lock = busy || Boolean(working) || linting

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[720px] px-6 py-10 lg:py-14">
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Wiki</h1>
            <p className="mt-1 text-[13px] text-ink-muted">
              {d ? (
                <>
                  {d.total} 頁
                  {COUNT_LABEL.filter(([k]) => d.counts[k]).map(([k, label]) => ` · ${label} ${d.counts[k]}`).join("")}
                </>
              ) : (
                "AI 維護的知識 wiki"
              )}
            </p>
          </div>
          {d && (
            <Button size="sm" variant="ghost" asChild>
              <a href={obsidianUrl(vaultName, d.index)}>
                <BookOpenTextIcon />
                總目錄
              </a>
            </Button>
          )}
          <Button size="sm" variant="outline" asChild>
            <a href={href({ view: "vault" })}>
              <GraphIcon />
              關聯圖
            </a>
          </Button>
        </header>

        {/* Query */}
        <form
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (question.trim() && d) onAsk(d.query_prompt.replace("{question}", question.trim()), { readonly: true })
          }}
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="問你的 Wiki，例如：平帶和超導有什麼關係？"
            className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-[14px] placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
          />
          <Button size="sm" type="submit" className="h-9" disabled={!question.trim() || busy}>
            提問
          </Button>
        </form>
        <p className="mt-1.5 text-[12px] text-ink-faint">在對話裡回答並附上依據的頁面；覺得回答值得保留，按回答下方的「存回 Wiki」。</p>

        {!d ? (
          <Skeleton className="mt-10 h-48 bg-subtle" />
        ) : (
          <>
            {/* Learning queue */}
            {d.learn.length > 0 && (
              <section className="mt-10">
                <H2>接下來學</H2>
                <p className="mt-2 text-[12.5px] text-ink-faint">你還沒標記「懂了」的概念，依你的文章有多常用到它排序。</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {d.learn.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      title={c.why}
                      onClick={() => setTrail([{ name: c.name, context: c.why }])}
                      className={cn(
                        "inline-flex h-7 items-center gap-1.5 rounded-sm border px-2.5 text-[13px] transition-colors",
                        c.explained ? "border-line-strong bg-surface text-ink hover:bg-subtle" : "border-dashed border-line-strong text-ink-muted hover:text-ink",
                      )}
                    >
                      {c.name}
                      <span className="text-[11.5px] text-ink-faint tabular-nums">{c.score}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Ingest */}
            <section className="mt-10">
              <H2
                aside={
                  <div className="flex gap-1">
                    <button type="button" className={tab(!showDone)} onClick={() => setShowDone(false)}>
                      待收錄 <span className="text-ink-faint tabular-nums">{pending}</span>
                    </button>
                    <button type="button" className={tab(showDone)} onClick={() => setShowDone(true)}>
                      已收錄 <span className="text-ink-faint tabular-nums">{done}</span>
                    </button>
                  </div>
                }
              >
                收錄來源
              </H2>
              <div className="mt-2 flex flex-wrap gap-1">
                {kinds.map((k) => (
                  <button key={k} type="button" className={tab(kind === k)} onClick={() => setKind(k)} aria-pressed={kind === k}>
                    {k}
                  </button>
                ))}
              </div>

              {last && (
                <IngestResult r={last.r} changes={last.changes} vaultName={vaultName} onAsk={onAsk} query={d.query_prompt} onReverted={load} />
              )}

              {list.length === 0 ? (
                <p className="mt-4 text-[13.5px] text-ink-faint">
                  {showDone ? "還沒有收錄任何來源。" : "這裡沒有待收錄的筆記。在硬知識、電子報按「保留」的文章會出現在這裡。"}
                </p>
              ) : (
                <ul className="mt-1 divide-y divide-line">
                  {list.slice(0, limit).map((c) => (
                    <li key={c.path} className="flex items-center gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <a href={obsidianUrl(vaultName, c.path)} className="block truncate text-[14px] text-ink hover:underline">
                          {c.title}
                        </a>
                        <p className="truncate text-[12px] text-ink-faint">
                          {c.kind} · {c.ingested ? `收錄於 ${timeAgo(c.ingested.at)}：${c.ingested.summary}` : timeAgo(new Date(c.mtime * 1000).toISOString())}
                        </p>
                      </div>
                      {working?.path === c.path ? (
                        <span className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-muted" aria-live="polite">
                          <ThinkingOrb state="weaving" size={20} theme="auto" />
                          {working.live}…
                        </span>
                      ) : (
                        <Button size="xs" variant={c.ingested ? "ghost" : "outline"} onClick={() => ingest(c.path)} disabled={lock}>
                          {c.ingested ? "重新收錄" : "編進 Wiki"}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {list.length > limit && (
                <Button variant="ghost" size="sm" className="mt-1" onClick={() => setLimit((l) => l + 20)}>
                  顯示更多
                </Button>
              )}
              {working && <p className="mt-2 text-[12px] text-ink-faint">每篇約 1–3 分鐘，會更新 index 和 log；完成後可以還原。</p>}
            </section>

            {/* Lint */}
            <section className="mt-10">
              <H2
                aside={
                  <Button size="xs" variant="ghost" onClick={lint} disabled={lock || d.total === 0}>
                    <StethoscopeIcon />
                    {d.lint_ai ? "再做一次深度健檢" : "深度健檢"}
                  </Button>
                }
              >
                健檢
              </H2>
              {linting && (
                <p className="rise-in mt-3 flex items-center gap-2.5 text-[13.5px] text-ink-muted" aria-live="polite">
                  <ThinkingOrb state="searching" size={20} theme="auto" />
                  正在找矛盾、過時說法與缺口…<span className="text-ink-faint">約 2–4 分鐘，只讀不改</span>
                </p>
              )}
              <ul className="mt-2 space-y-2 text-[13.5px]">
                {d.lint.missing.length > 0 && (
                  <li className="flex items-start gap-3">
                    <div className="min-w-0 flex-1 text-ink-muted">
                      <span className="text-ink">被連到但還沒有頁面</span>：{d.lint.missing.slice(0, 8).map((m) => `${m.name}（${m.count}）`).join("、")}
                    </div>
                    <Button size="xs" variant="ghost" disabled={busy}
                      onClick={() => onAsk(`照 CLAUDE.md 的「Wiki」規則，為這些被連到但還沒有頁面的名稱建立 Wiki 頁面（判斷該放 主題／概念／人物與組織）：${d.lint.missing.slice(0, 8).map((m) => m.name).join("、")}。先讀連到它們的頁面了解脈絡，更新 AI/Wiki/index.md，並在 AI/Wiki/log.md 追加一筆 lint 紀錄。`)}>
                      補上
                    </Button>
                  </li>
                )}
                {(d.lint.orphans.length > 0 || d.lint.not_indexed.length > 0) && (
                  <li className="flex items-start gap-3">
                    <div className="min-w-0 flex-1 text-ink-muted">
                      {d.lint.orphans.length > 0 && <span><span className="text-ink">沒有被連到</span>：{d.lint.orphans.slice(0, 6).join("、")}　</span>}
                      {d.lint.not_indexed.length > 0 && <span><span className="text-ink">不在總目錄</span>：{d.lint.not_indexed.slice(0, 6).join("、")}</span>}
                    </div>
                    <Button size="xs" variant="ghost" disabled={busy}
                      onClick={() => onAsk(`照 CLAUDE.md 的「Wiki」規則整理 Wiki 的連結：把這些頁面加進 AI/Wiki/index.md 的對應分類：${d.lint.not_indexed.join("、") || "（無）"}；為這些沒有被連到的頁面找出相關頁並互加連結：${d.lint.orphans.join("、") || "（無）"}。在 AI/Wiki/log.md 追加一筆 lint 紀錄。`)}>
                      整理
                    </Button>
                  </li>
                )}
                {!d.lint.missing.length && !d.lint.orphans.length && !d.lint.not_indexed.length && (
                  <li className="text-ink-faint">結構沒有問題。</li>
                )}
              </ul>
              {d.lint_ai && (
                <div className="mt-4">
                  <p className="text-[12px] text-ink-faint">深度健檢 · {timeAgo(d.lint_ai.at)}</p>
                  <ul className="mt-1 divide-y divide-line">
                    {d.lint_ai.issues.map((it, i) => (
                      <li key={i} className="flex items-start gap-3 py-2.5">
                        <span className="mt-0.5 shrink-0 rounded-sm bg-subtle px-1.5 py-0.5 text-[11.5px] text-ink-muted">{it.kind}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] text-ink">{it.title}</p>
                          <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-muted">{it.detail}</p>
                        </div>
                        {it.fix && (
                          <Button size="xs" variant="ghost" disabled={busy}
                            onClick={() => onAsk(it.kind === "值得研究" ? d.query_prompt.replace("{question}", it.title) : `${it.fix}（照 CLAUDE.md 的「Wiki」規則，完成後在 AI/Wiki/log.md 追加一筆 lint 紀錄）`, { readonly: it.kind === "值得研究" })}>
                            {it.kind === "值得研究" ? "問問看" : "修正"}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Log */}
            {d.recent.length > 0 && (
              <section className="mt-10">
                <H2
                  aside={
                    <a href={obsidianUrl(vaultName, d.log)} className="text-[12px] text-ink-faint hover:text-ink">
                      完整紀錄
                    </a>
                  }
                >
                  最近紀錄
                </H2>
                <ul className="mt-2 space-y-1.5">
                  {d.recent.map((e, i) => (
                    <li key={i} className="flex gap-3 text-[13px]">
                      <span className="shrink-0 text-ink-faint tabular-nums">{e.date.slice(5).replace("-", "/")}</span>
                      <span className="shrink-0 font-mono text-[12px] text-ink-faint">{e.action}</span>
                      <span className="min-w-0 truncate text-ink-muted">{e.title}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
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
