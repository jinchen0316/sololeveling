import { useRef, useState } from "react"
import { DownloadSimpleIcon, FloppyDiskIcon, TrashIcon, UploadSimpleIcon, XIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { notify } from "@/lib/world"
import { clearAll, exportText, importText, iso, load } from "@/static/store"

/** 備份: records live only in this browser, so this is how they are kept safe or moved to another device. */
export function Backup({ open, onClose }: { open: boolean; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const refresh = () => window.dispatchEvent(new Event("focus")) // every page re-reads its data

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportText()], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `升級系統備份-${iso()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const restore = async (f: File) => {
    if (!confirm("匯入會取代這個瀏覽器現在的所有紀錄。確定？")) return
    setBusy(true)
    try {
      const s = importText(await f.text())
      notify("備份已匯入", `從 ${s.started} 開始，共 ${Object.keys(s.logs).length} 天有紀錄`)
      refresh()
      onClose()
    } catch (e) {
      toast.error("匯入失敗，原本的紀錄沒有變動", { description: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  const wipe = () => {
    if (!confirm("清除這個瀏覽器的所有紀錄，從今天重新開始？沒有備份的話就找不回來了。")) return
    clearAll()
    notify("已重新開始")
    refresh()
    onClose()
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto border-l border-[rgb(94_203_255/0.4)] bg-[rgb(7_14_30)] p-0 text-[rgb(219_232_255)] sm:max-w-[420px] [&>button]:hidden">
        <SheetTitle className="sr-only">備份</SheetTitle>
        <div className="space-y-5 p-6 text-[13.5px] leading-relaxed">
          <div className="flex items-center gap-2">
            <FloppyDiskIcon className="size-5 text-[rgb(94_203_255)]" />
            <p className="sys-glow-text flex-1 text-[18px] font-semibold">備份</p>
            <button type="button" onClick={onClose} className="hud-icon" aria-label="關閉"><XIcon className="size-4" /></button>
          </div>
          <p className="text-[rgb(219_232_255/0.8)]">
            紀錄只存在這個瀏覽器，不會上傳，也不會自動同步到其他裝置。清除瀏覽資料會一起刪掉，建議定期下載備份。
          </p>
          {open && <p className="text-[12.5px] text-[rgb(219_232_255/0.55)]">目前：從 {load().started} 開始，{Object.keys(load().logs).length} 天有紀錄。</p>}
          <div className="flex flex-col items-start gap-3">
            <Button onClick={download}><DownloadSimpleIcon />下載備份檔</Button>
            <Button variant="outline" disabled={busy} onClick={() => file.current?.click()}><UploadSimpleIcon />匯入備份檔</Button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" aria-label="選擇備份檔"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void restore(f) }} />
          </div>
          <p className="text-[12.5px] text-[rgb(219_232_255/0.55)]">換手機或電腦：在舊裝置下載，到新裝置匯入。</p>
          <button type="button" onClick={wipe} className="flex items-center gap-1.5 text-[12.5px] text-[rgb(255_150_150/0.85)] hover:text-[rgb(255_150_150)]">
            <TrashIcon className="size-4" />清除所有紀錄，重新開始
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
