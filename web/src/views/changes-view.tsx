import { useCallback, useEffect, useState } from "react"
import { ArrowCounterClockwiseIcon, ArrowLeftIcon, ClockCounterClockwiseIcon } from "@phosphor-icons/react"
import { DiffView } from "@/components/diff-view"
import { RevertDialog } from "@/components/revert-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, type Commit } from "@/lib/api"
import { commitTitle } from "@/lib/format"
import { href, navigate } from "@/lib/router"
import { cn } from "@/lib/utils"

function ListSkeleton() {
  return (
    <div className="space-y-1 p-2">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="space-y-2 rounded-md px-3 py-3">
          <Skeleton className="h-3.5 w-2/3 bg-subtle" />
          <Skeleton className="h-3 w-1/2 bg-subtle" />
        </div>
      ))}
    </div>
  )
}

export function ChangesView({ sha, refreshKey }: { sha?: string; refreshKey: number }) {
  const [commits, setCommits] = useState<Commit[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [diff, setDiff] = useState<string | null>(null)

  const load = useCallback(() => {
    api.history().then(setCommits, (e: Error) => setError(e.message))
  }, [])
  useEffect(load, [load, refreshKey])

  // Default to the newest commit on wide screens.
  const selected = commits?.find((c) => c.sha === sha) ?? null
  useEffect(() => {
    if (!sha && commits?.length && window.matchMedia("(min-width: 1024px)").matches) {
      navigate({ view: "changes", sha: commits[0].sha }, { replace: true })
    }
  }, [sha, commits])

  useEffect(() => {
    if (!sha) return
    setDiff(null)
    api.commit(sha).then((r) => setDiff(r.diff), (e: Error) => setDiff(`無法載入差異：${e.message}`))
  }, [sha])

  return (
    <div className="flex h-full min-h-0">
      {/* Commit list */}
      <div className={cn("flex w-full flex-col border-line lg:w-[340px] lg:shrink-0 lg:border-r", sha && "hidden lg:flex")}>
        <header className="flex h-14 shrink-0 items-center border-b border-line px-5">
          <h1 className="text-[15px] font-semibold tracking-[-0.01em]">變更紀錄</h1>
          {commits && <span className="ml-2 text-[12.5px] text-ink-faint tabular-nums">{commits.length}</span>}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {error ? (
            <p className="m-4 rounded-lg bg-negative-soft px-3.5 py-2.5 text-[13.5px] text-negative">{error}</p>
          ) : !commits ? (
            <ListSkeleton />
          ) : commits.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <ClockCounterClockwiseIcon className="mx-auto size-6 text-ink-faint" />
              <p className="mt-3 text-[14px] font-medium">還沒有任何變更</p>
              <p className="mt-1 text-[13px] text-ink-muted">Agent 修改筆記後，每一次都會出現在這裡。</p>
            </div>
          ) : (
            <ul className="p-2">
              {commits.map((c) => (
                <li key={c.sha}>
                  <a
                    href={href({ view: "changes", sha: c.sha })}
                    className={cn(
                      "block rounded-md px-3 py-2.5 transition-colors",
                      c.sha === sha ? "bg-subtle" : "hover:bg-subtle/60",
                    )}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-ink">{commitTitle(c.subject)}</span>
                      <span className="shrink-0 font-mono text-[11.5px] tabular-nums">
                        {c.additions > 0 && <span className="text-positive">+{c.additions}</span>}{" "}
                        {c.deletions > 0 && <span className="text-negative">−{c.deletions}</span>}
                      </span>
                    </div>
                    <div className="mt-0.5 flex gap-2 text-[12px] text-ink-muted">
                      <span className="tabular-nums">{c.date}</span>
                      <span>·</span>
                      <span className="min-w-0 truncate">
                        {c.files.length === 1 ? c.files[0].split("/").pop() : `${c.files.length} 個檔案`}
                      </span>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Detail */}
      <div className={cn("min-w-0 flex-1 flex-col", sha ? "flex" : "hidden lg:flex")}>
        {selected ? (
          <>
            <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4 lg:px-6">
              <Button variant="ghost" size="icon-sm" className="lg:hidden" asChild aria-label="返回列表">
                <a href={href({ view: "changes" })}>
                  <ArrowLeftIcon />
                </a>
              </Button>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{commitTitle(selected.subject)}</h2>
              </div>
              <span className="hidden font-mono text-[12px] text-ink-faint sm:inline">{selected.short}</span>
              <RevertDialog sha={selected.sha} fileCount={selected.files.length} onReverted={load}>
                <Button variant="outline" size="sm">
                  <ArrowCounterClockwiseIcon />
                  還原
                </Button>
              </RevertDialog>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:px-6">
              <p className="mb-4 text-[13px] text-ink-muted">
                {selected.date} · {selected.files.length} 個檔案 ·{" "}
                <span className="text-positive">新增 {selected.additions} 行</span> ·{" "}
                <span className="text-negative">刪除 {selected.deletions} 行</span>
              </p>
              {diff === null ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full rounded-lg bg-subtle" />
                  <Skeleton className="h-40 w-full rounded-lg bg-subtle" />
                </div>
              ) : (
                <DiffView diff={diff} />
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-8 text-center text-[13.5px] text-ink-muted">
            {commits?.length ? "選擇左側的一筆變更來查看內容" : null}
          </div>
        )}
      </div>
    </div>
  )
}
