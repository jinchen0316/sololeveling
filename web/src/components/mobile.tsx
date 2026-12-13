import { useEffect, useState } from "react"
import { DeviceMobileIcon, ListIcon, MagnifyingGlassIcon, PenNibIcon, PlusIcon, SunHorizonIcon, SwordIcon, XIcon } from "@phosphor-icons/react"
import QRCode from "qrcode"
import { toast } from "sonner"
import { NAV } from "@/components/sidebar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { api, type RemoteStatus, type TodayLogs } from "@/lib/api"
import { STATIC } from "@/lib/features"
import { href, type Route } from "@/lib/router"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

const HINT: Record<string, string> = {
  運動: "深蹲 5x5 80kg、跑步 30 分", 專注: "寫報告 90 分", 睡眠: "7.5 小時", 飲食: "午餐 雞腿便當、拿鐵", 體重: "72.5",
  旅遊: "京都：清水寺", 新聞: "來源：一句心得", 創作: "插畫 60 分", 互動: "和朋友吃飯聊天", 語言: "日文 20 分", 學習: "讀《原子習慣》30 分",
}

/** 快速記錄: one line into today's daily note 「## 紀錄」, in the user's own words. */
export function QuickLog({ open, kind: want, onClose }: { open: boolean; kind?: string; onClose: () => void }) {
  const [d, setD] = useState<TodayLogs | null>(null)
  const [kind, setKind] = useState("運動")
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!open) return
    if (want) setKind(want)
    api.todayLogs().then(setD, (e: Error) => toast.error(e.message))
  }, [open, want])
  const remove = async (i: number) => {
    setD(await api.removeLog(i))
    window.dispatchEvent(new Event("focus"))
  }
  const save = async () => {
    if (!text.trim()) return
    setSaving(true)
    try {
      setD(await api.addLog(kind, text))
      notify(`已記錄：${kind}`, text)
      setText("")
      window.dispatchEvent(new Event("focus")) // pages that read the daily note refresh
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[85dvh] gap-0 overflow-y-auto border-t border-[rgb(94_203_255/0.4)] bg-[rgb(7_14_30)] p-0 pb-[env(safe-area-inset-bottom)] text-[rgb(219_232_255)] [&>button]:hidden md:mx-auto md:max-w-[560px]">
        <SheetTitle className="sr-only">快速記錄</SheetTitle>
        <div className="flex items-center gap-2 border-b border-[rgb(94_203_255/0.2)] px-4 py-3">
          <span className="hud-diamond" aria-hidden />
          <span className="sys-label sys-glow-text">quick log</span>
          <span className="text-[13px] text-[rgb(219_232_255/0.7)]">快速記錄</span>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="hud-icon" aria-label="關閉"><XIcon className="size-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap gap-1.5">
            {(d?.kinds ?? Object.keys(HINT).filter((k) => STATIC || k !== "學習")).map((k) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={cn("hud-slot px-3 py-1.5 text-[13.5px]", kind === k && "on")}>{k}</button>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); save() }} className="flex gap-2">
            <input className="hud-input min-w-0 flex-1 text-[15px]" value={text} onChange={(e) => setText(e.target.value)}
              placeholder={`例如：${HINT[kind] ?? ""}`} enterKeyHint="done" />
            <Button type="submit" disabled={saving || !text.trim()}>記錄</Button>
          </form>
          <p className="text-[11.5px] text-[rgb(219_232_255/0.45)]">{STATIC ? "存在這個瀏覽器裡，會算經驗值。有時間的請寫分鐘或小時，例如「30 分」。" : `寫進今天每日筆記的「## 紀錄」：「- ${kind}：…」。這是你自己的紀錄，會算經驗值。`}</p>
          {d && d.lines.length > 0 && (
            <div className="border-t border-[rgb(94_203_255/0.15)] pt-3">
              <p className="sys-label mb-1.5">today</p>
              <ul className="space-y-1 text-[13px]">
                {d.lines.map((l, i) => (
                  <li key={i} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 break-words"><span className="text-[rgb(94_203_255)]">{l.kind}</span>：{l.text}</span>
                    {STATIC && <button type="button" onClick={() => void remove(i)} className="shrink-0 p-1 text-[rgb(219_232_255/0.45)] hover:text-white" aria-label={`刪除 ${l.kind}：${l.text}`}><XIcon className="size-3.5" /></button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** The phone's bottom bar: the places used most on the go, plus quick log, search and the full menu. */
export function MobileNav({ route, onLog, onSearch, onMenu }: { route: Route; onLog: () => void; onSearch: () => void; onMenu: () => void }) {
  const active = (view: string) => (NAV.find((n) => n.view === view)?.owns as readonly string[] | undefined)?.includes(route.view)
  const second = STATIC ? { view: "gates" as const, icon: SwordIcon, label: "副本" } : { view: "writing" as const, icon: PenNibIcon, label: "工作檯" }
  const item = "flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[10.5px]"
  return (
    <nav className="sys-window !fixed inset-x-2 bottom-2 z-40 flex items-stretch px-1 pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="手機導覽">
      <a href={href({ view: "today" })} className={cn(item, active("today") ? "text-[rgb(94_203_255)]" : "text-[rgb(219_232_255/0.7)]")}>
        <SunHorizonIcon className="size-5" weight={active("today") ? "fill" : "regular"} />狀態
      </a>
      <a href={href({ view: second.view })} className={cn(item, active(second.view) ? "text-[rgb(94_203_255)]" : "text-[rgb(219_232_255/0.7)]")}>
        <second.icon className="size-5" weight={active(second.view) ? "fill" : "regular"} />{second.label}
      </a>
      <button type="button" onClick={onLog} className={cn(item, "text-[rgb(255_210_120)]")}>
        <span className="-mt-4 grid size-11 place-items-center rounded-full border border-[rgb(255_210_120/0.7)] bg-[rgb(7_14_30)] shadow-[0_0_16px_-2px_rgb(255_210_120/0.6)]">
          <PlusIcon className="size-5" weight="bold" />
        </span>
        記錄
      </button>
      <button type="button" onClick={onSearch} className={cn(item, "text-[rgb(219_232_255/0.7)]")}>
        <MagnifyingGlassIcon className="size-5" />搜尋
      </button>
      <button type="button" onClick={onMenu} className={cn(item, "text-[rgb(219_232_255/0.7)]")}>
        <ListIcon className="size-5" />選單
      </button>
    </nav>
  )
}

/** 手機連線 (desktop): QR code that signs a phone in, and how to turn access on. */
export function PhoneConnect({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [s, setS] = useState<RemoteStatus | null>(null)
  const [qr, setQr] = useState<string>("")
  const [pick, setPick] = useState(0)
  useEffect(() => {
    if (open) api.remote().then(setS, (e: Error) => toast.error(e.message))
  }, [open])
  const url = s?.urls[pick] ?? ""
  useEffect(() => {
    if (!url) return setQr("")
    QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#07101f", light: "#e8f6ff" } }).then(setQr, () => setQr(""))
  }, [url])
  const reset = async () => {
    if (!confirm("重設後，已經連過的手機都要重新掃描。確定？")) return
    setS(await api.remoteReset())
  }
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[420px] [&>button]:hidden">
        <SheetTitle className="sr-only">手機連線</SheetTitle>
        <div className="p-6">
          <div className="flex items-center gap-2">
            <DeviceMobileIcon className="size-5 text-[rgb(94_203_255)]" />
            <p className="sys-glow-text flex-1 text-[18px] font-semibold">手機連線</p>
            <button type="button" onClick={onClose} className="hud-icon" aria-label="關閉"><XIcon className="size-4" /></button>
          </div>
          {!s ? <p className="mt-6 text-[13px] text-[rgb(219_232_255/0.5)]">讀取中…</p> : !s.lan && !s.tailnet ? (
            <div className="mt-5 space-y-3 text-[13.5px] leading-relaxed text-[rgb(219_232_255/0.8)]">
              <p>現在只有這台電腦能開。</p>
              <p className="font-semibold">在外面也能用（Tailscale）</p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>電腦和手機都裝 Tailscale，登入同一個帳號。</li>
                <li>在電腦的 PowerShell 執行 <code className="text-[rgb(94_203_255)]">tailscale serve --bg 8765</code></li>
                <li>重新打開這個面板，用手機掃 QR code。</li>
              </ol>
              <p className="font-semibold">只在同一個 Wi-Fi 用</p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>關掉目前的 dashboard。</li>
                <li>在 vault-agent 資料夾用 PowerShell 執行 <code className="text-[rgb(94_203_255)]">./start-dashboard.ps1 -Lan</code></li>
                <li>Windows 防火牆問要不要允許時，只勾「私人網路」。</li>
                <li>回到這裡，用手機掃 QR code。</li>
              </ol>
              <p className="text-[12px] text-[rgb(219_232_255/0.5)]">手機要有通行碼才能進來（掃 QR code 就會帶上），陌生裝置打不開。</p>
            </div>
          ) : (
            <div className="mt-5 space-y-3 text-[13px] text-[rgb(219_232_255/0.8)]">
              <p>{new URL(url || location.href).hostname.endsWith(".ts.net") ? "手機開著 Tailscale，在哪裡都能連。用相機掃描：" : "手機連上同一個 Wi-Fi，用相機掃描："}</p>
              {qr && <img src={qr} alt="手機連線 QR code" className="mx-auto w-60 border border-[rgb(94_203_255/0.4)]" />}
              {s.urls.length > 1 && (
                <div className="flex flex-wrap justify-center gap-1">
                  {s.urls.map((u, i) => <button key={u} type="button" onClick={() => setPick(i)} className={cn("hud-slot px-2 py-0.5 text-[11.5px]", pick === i && "on")}>{new URL(u).hostname}</button>)}
                </div>
              )}
              <p className="text-[12px] leading-relaxed text-[rgb(219_232_255/0.55)]">打開後在瀏覽器選「加入主畫面」，就會像 App 一樣全螢幕開啟。通行碼會記在手機上一年。</p>
              <p className="break-all font-mono text-[10.5px] text-[rgb(219_232_255/0.35)]">{url}</p>
              <button type="button" onClick={reset} className="text-[12px] text-[rgb(255_150_150/0.8)] hover:text-[rgb(255_150_150)]">重設通行碼（登出所有手機）</button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
