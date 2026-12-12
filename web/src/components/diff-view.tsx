import { useMemo, useState } from "react"
import { CaretRightIcon } from "@phosphor-icons/react"
import { cn } from "@/lib/utils"

type Line = { kind: "add" | "del" | "ctx" | "hunk"; text: string; old?: number; new?: number }
type FileDiff = { path: string; status: "A" | "M" | "D" | "R"; lines: Line[]; adds: number; dels: number }

function parse(diff: string): FileDiff[] {
  const files: FileDiff[] = []
  let file: FileDiff | null = null
  let o = 0
  let n = 0
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("diff --git ")) {
      const m = raw.match(/^diff --git a\/(.+) b\/(.+)$/)
      file = { path: m ? m[2] : raw, status: "M", lines: [], adds: 0, dels: 0 }
      files.push(file)
      continue
    }
    if (!file) continue
    if (raw.startsWith("new file")) file.status = "A"
    else if (raw.startsWith("deleted file")) file.status = "D"
    else if (raw.startsWith("rename from")) file.status = "R"
    else if (raw.startsWith("index ") || raw.startsWith("--- ") || raw.startsWith("+++ ") || raw.startsWith("similarity") || raw.startsWith("rename to")) continue
    else if (raw.startsWith("@@")) {
      const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/)
      o = m ? Number(m[1]) : 0
      n = m ? Number(m[2]) : 0
      file.lines.push({ kind: "hunk", text: m?.[3]?.trim() ?? "" })
    } else if (raw.startsWith("+")) {
      file.lines.push({ kind: "add", text: raw.slice(1), new: n++ })
      file.adds++
    } else if (raw.startsWith("-")) {
      file.lines.push({ kind: "del", text: raw.slice(1), old: o++ })
      file.dels++
    } else if (raw.startsWith(" ")) {
      file.lines.push({ kind: "ctx", text: raw.slice(1), old: o++, new: n++ })
    }
  }
  return files
}

const STATUS_LABEL = { A: "新增", M: "修改", D: "刪除", R: "移動" }
const STATUS_TONE = { A: "text-positive", M: "text-caution", D: "text-negative", R: "text-info" }

function FileBlock({ file }: { file: FileDiff }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="overflow-hidden rounded-lg border border-line">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 bg-surface px-3.5 py-2.5 text-left hover:bg-subtle"
      >
        <CaretRightIcon className={cn("size-3.5 shrink-0 text-ink-faint transition-transform duration-150", open && "rotate-90")} />
        <span className={cn("shrink-0 text-[12px]", STATUS_TONE[file.status])}>{STATUS_LABEL[file.status]}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink">{file.path}</span>
        <span className="shrink-0 font-mono text-[12px] tabular-nums">
          {file.adds > 0 && <span className="text-positive">+{file.adds}</span>}
          {file.adds > 0 && file.dels > 0 && " "}
          {file.dels > 0 && <span className="text-negative">−{file.dels}</span>}
        </span>
      </button>
      {open && (
        <div className="overflow-x-auto border-t border-line bg-surface">
          <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.65]">
            <tbody>
              {file.lines.map((l, i) =>
                l.kind === "hunk" ? (
                  <tr key={i} className="bg-subtle/60">
                    <td colSpan={3} className="px-3.5 py-0.5 text-[11.5px] text-ink-faint">
                      {l.text || "⋯"}
                    </td>
                  </tr>
                ) : (
                  <tr key={i} className={cn(l.kind === "add" && "bg-positive-soft", l.kind === "del" && "bg-negative-soft")}>
                    <td className="w-10 px-2 text-right align-top text-ink-faint/70 select-none tabular-nums">{l.old ?? ""}</td>
                    <td className="w-10 px-2 text-right align-top text-ink-faint/70 select-none tabular-nums">{l.new ?? ""}</td>
                    <td
                      className={cn(
                        "pr-4 pl-2 whitespace-pre-wrap break-all",
                        l.kind === "add" && "text-positive",
                        l.kind === "del" && "text-negative",
                        l.kind === "ctx" && "text-ink-muted",
                      )}
                    >
                      <span className="mr-2 inline-block w-2 select-none">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : ""}</span>
                      {l.text || " "}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function DiffView({ diff }: { diff: string }) {
  const files = useMemo(() => parse(diff), [diff])
  if (!files.length) return <p className="text-[13.5px] text-ink-muted">這次變更沒有文字內容的差異。</p>
  return (
    <div className="space-y-3">
      {files.map((f) => (
        <FileBlock key={f.path} file={f} />
      ))}
    </div>
  )
}
