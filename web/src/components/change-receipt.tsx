import { ArrowCounterClockwiseIcon, ArrowSquareOutIcon, CheckCircleIcon, GitDiffIcon } from "@phosphor-icons/react"
import { RevertDialog } from "@/components/revert-dialog"
import { Button } from "@/components/ui/button"
import { obsidianUrl, type ChangeSet } from "@/lib/api"
import { FILE_STATUS } from "@/lib/format"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"

type Props = {
  changes: ChangeSet
  vaultName: string
  reverted?: boolean
  onReverted: () => void
}

export function ChangeReceipt({ changes, vaultName, reverted, onReverted }: Props) {
  const { files } = changes
  const shown = files.slice(0, 6)

  return (
    <div className="rise-in mt-4 rounded-lg border border-line">
      <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
        {reverted ? (
          <ArrowCounterClockwiseIcon className="size-4 text-ink-faint" />
        ) : (
          <CheckCircleIcon weight="fill" className="size-4 text-positive" />
        )}
        <span className={cn("text-[13.5px] font-medium", reverted && "text-ink-muted line-through decoration-ink-faint")}>
          修改了 {files.length} 個檔案
        </span>
        {reverted && <span className="text-[12.5px] text-ink-muted">已還原</span>}
        <span className="flex-1" />
        <Button variant="ghost" size="xs" asChild>
          <a href={href({ view: "changes", sha: changes.head })}>
            <GitDiffIcon />
            查看差異
          </a>
        </Button>
        {!reverted && (
          <RevertDialog
            sha={changes.head}
            base={changes.commits > 1 ? changes.base : undefined}
            fileCount={files.length}
            onReverted={onReverted}
          >
            <Button variant="ghost" size="xs">
              <ArrowCounterClockwiseIcon />
              還原
            </Button>
          </RevertDialog>
        )}
      </div>
      <ul className="py-1.5">
        {shown.map((f) => {
          const s = FILE_STATUS[f.status] ?? FILE_STATUS.M
          const openable = f.status !== "D" && f.path.endsWith(".md") && !reverted
          return (
            <li key={f.path} className="group flex items-center gap-2.5 px-3.5 py-1 text-[13px]">
              <span className={cn("w-7 shrink-0 text-[12px]", s.tone)}>{s.label}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink-muted">{f.path}</span>
              {openable && (
                <a
                  href={obsidianUrl(vaultName, f.path)}
                  className="flex items-center gap-1 text-[12px] text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 hover:text-ink focus-visible:opacity-100"
                >
                  在 Obsidian 開啟
                  <ArrowSquareOutIcon className="size-3.5" />
                </a>
              )}
            </li>
          )
        })}
        {files.length > shown.length && (
          <li className="px-3.5 py-1 text-[12.5px] text-ink-faint">還有 {files.length - shown.length} 個檔案</li>
        )}
      </ul>
    </div>
  )
}
