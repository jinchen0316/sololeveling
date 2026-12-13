import { SystemPanel } from "@/components/system-panel"

export function TodayView({ vaultName }: { vaultName: string }) {
  // Overview of 狀態: just the status window, full width like the 體質 and 技能 sections below.
  return (
    <div className="h-full overflow-y-auto">
      <div className="rise-in mx-auto max-w-[1100px] px-4 pt-6 pb-4 sm:px-6">
        <SystemPanel vaultName={vaultName} />
      </div>
    </div>
  )
}
