import { useState } from "react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { api } from "@/lib/api"

type Props = {
  sha: string
  base?: string
  fileCount: number
  onReverted: () => void
  children: React.ReactNode
}

export function RevertDialog({ sha, base, fileCount, onReverted, children }: Props) {
  const [busy, setBusy] = useState(false)

  const revert = async () => {
    setBusy(true)
    try {
      await api.revert(sha, base)
      toast.success("已還原", { description: `${fileCount} 個檔案回到修改前的狀態` })
      onReverted()
    } catch (e) {
      toast.error("無法還原", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>還原這次的修改？</AlertDialogTitle>
          <AlertDialogDescription className="text-[13.5px] leading-relaxed text-ink-muted">
            {fileCount} 個檔案會回到修改前的樣子。這個動作本身也會留下紀錄，之後隨時可以再改回來。
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={revert} disabled={busy}>
            還原
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
