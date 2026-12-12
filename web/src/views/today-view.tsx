import { useCallback, useEffect, useState } from "react"
import { SystemPanel } from "@/components/system-panel"
import { ArrowSquareOutIcon, SparkleIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, obsidianUrl, type RoadmapData } from "@/lib/api"
import { cn } from "@/lib/utils"


type Props = {
  vaultName: string
  busy: boolean
  onAsk: (prompt: string, opts?: { google?: boolean; readonly?: boolean }) => void
}

export function Roadmap({ busy, onAsk }: { busy: boolean; onAsk: Props["onAsk"] }) {
  const [r, setR] = useState<RoadmapData | null>(null)
  const [vaultName, setVaultName] = useState("vault")
  const load = useCallback(() => api.roadmap().then(setR, (e: Error) => toast.error("無法讀取改進清單", { description: e.message })), [])
  useEffect(() => {
    load()
    api.status().then((s) => setVaultName(s.vault_name), () => undefined)
  }, [load])

  const toggle = async (line: number, raw: string) => {
    try {
      setR(await api.toggleRoadmap(line, raw))
    } catch (e) {
      toast.error((e as Error).message)
      load()
    }
  }

  if (!r) return <Skeleton className="mt-8 h-40 bg-subtle" />
  return (
    <section className="rise-in mt-8">
      <div className="flex items-baseline gap-3">
        <h2 className="flex-1 text-[16.5px] font-semibold tracking-[-0.01em]">接下來可以改進的</h2>
        <span className="text-[12.5px] text-ink-faint tabular-nums">
          {r.done} / {r.total} 完成
        </span>
      </div>
      <div className="mt-5 space-y-7">
        {r.groups.map((g) => (
          <div key={g.title}>
            <h3 className="mb-1.5 text-[13px] font-medium text-ink-muted">{g.title}</h3>
            <ul>
              {g.items.map((it) => (
                <li key={it.line}>
                  <label className="group flex cursor-pointer gap-3 rounded-md px-2 py-2 hover:bg-subtle">
                    <input type="checkbox" checked={it.done} onChange={() => toggle(it.line, it.raw)} className="mt-[5px] size-3.5 shrink-0 accent-[var(--ink)]" />
                    <span className={cn("min-w-0", it.done && "text-ink-faint line-through decoration-ink-faint")}>
                      <span className="text-[14.5px] text-ink">{it.title}</span>
                      {it.description && <span className="block text-[13px] leading-relaxed text-ink-muted">{it.description}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-1">
        <Button variant="ghost" size="sm" onClick={() => onAsk(r.suggest_prompt)} disabled={busy}>
          <SparkleIcon />
          請 AI 提出新建議
        </Button>
        <Button variant="ghost" size="sm" asChild>
          <a href={obsidianUrl(vaultName, r.note)}>
            <ArrowSquareOutIcon />
            在 Obsidian 編輯
          </a>
        </Button>
      </div>
    </section>
  )
}

export function TodayView({ vaultName }: Props) {
  // Overview of 狀態: just the status window, full width like the 體質 and 技能 sections below.
  return (
    <div className="h-full overflow-y-auto">
      <div className="rise-in mx-auto max-w-[1100px] px-4 pt-6 pb-4 sm:px-6">
        <SystemPanel vaultName={vaultName} />
      </div>
    </div>
  )
}
