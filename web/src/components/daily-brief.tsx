import { useCallback, useEffect, useState } from "react"
import { ArrowClockwiseIcon, NotePencilIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import { api, obsidianUrl, type Digest } from "@/lib/api"
import { href } from "@/lib/router"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

function Block({ code, title, link, children }: { code: string; title: string; link?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border border-[rgb(94_203_255/0.16)] px-4 py-3">
      <div className="mb-1.5 flex items-baseline gap-2">
        <span className="sys-label text-[9.5px]">{code}</span>
        <span className="text-[12.5px] text-[rgb(219_232_255/0.7)]">{title}</span>
        <span className="flex-1" />
        {link && <a href={link} className="text-[11.5px] text-[rgb(94_203_255)] hover:text-white">前往 →</a>}
      </div>
      <div className="space-y-1 text-[13px] leading-relaxed">{children}</div>
    </div>
  )
}

/** 今日簡報: one look at everything that matters today, gathered from every area (no AI call). */
export function DailyBrief({ vaultName }: { vaultName: string }) {
  const [d, setD] = useState<Digest | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback((refresh = false) => api.digest(refresh).then(setD, (e: Error) => toast.error("無法產生今日簡報", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  const toNote = async () => {
    setBusy(true)
    try {
      const r = await api.digestToDaily()
      notify("已寫進今天的每日筆記", `${r.path}「## 今日簡報」`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!d) return <Skeleton className="h-48 bg-subtle" />

  const comp = d.companies.filter((c) => c.items.length)
  return (
    <Win code="DAILY BRIEF" title={`今日簡報 · ${d.date}`} aside={
      <div className="flex items-center gap-3 text-[12px]">
        <button type="button" onClick={() => load(true)} className="flex items-center gap-1 text-[rgb(219_232_255/0.55)] hover:text-white"><ArrowClockwiseIcon className="size-3.5" />重新整理</button>
        <button type="button" onClick={toNote} disabled={busy} className="flex items-center gap-1 text-[rgb(94_203_255)] hover:text-white disabled:opacity-40"><NotePencilIcon className="size-3.5" />寫進每日筆記</button>
      </div>
    }>
      {d.focus.length > 0 && (
        <ol className="mb-4 space-y-1">
          {d.focus.map((f, i) => (
            <li key={f} className="flex gap-3 text-[14.5px]"><span className={cn("sys-check", i === 0 && "on")}>{i + 1}</span>{f}</li>
          ))}
        </ol>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {d.calendar && d.calendar.events.length > 0 && (
          <Block code="CALENDAR" title="今天的行程">
            {d.calendar.events.map((e, i) => <p key={i}><span className="font-mono text-[12px] text-[rgb(219_232_255/0.55)]">{e.start}</span> {e.title}</p>)}
          </Block>
        )}
        {d.training && (d.training.session || d.training.recovering.length > 0) && (
          <Block code="TRAINING" title="訓練" link={href({ view: "vit" })}>
            {d.training.session && <p>建議練<b className="sys-glow-text">{d.training.session}</b>：{d.training.muscles.join("、")}</p>}
            {d.training.recovering.length > 0 && <p className="text-[12px] text-[rgb(255_170_110)]">恢復中：{d.training.recovering.join("、")}</p>}
          </Block>
        )}
        {d.reading && (
          <Block code="READING" title="閱讀" link={href({ view: "books" })}>
            {d.reading.reading.map((t) => <p key={t}>在讀《{t}》</p>)}
            {d.reading.next.map((x) => <p key={x.title} className="text-[12.5px] text-[rgb(219_232_255/0.7)]">下一本《{x.title}》</p>)}
          </Block>
        )}
        {d.learning && (
          <Block code="LEARN" title="可以學的下一個主題">
            {d.learning.maps.map((m) => (
              <p key={m.map}><a href={`#/${m.view}`} className="hover:text-[rgb(94_203_255)]">{m.map}：{m.topic}</a> <span className="font-mono text-[11px] text-[rgb(219_232_255/0.45)]">{m.known}/{m.total}</span></p>
            ))}
            {d.words?.due.map((w) => <p key={w.lang} className="text-[12.5px]"><a href={href({ view: "lang" })} className="text-[rgb(255_210_120)] hover:text-white">{w.lang}單字待複習 {w.due} 個</a></p>)}
          </Block>
        )}
        {d.card && (
          <Block code="REVISIT" title={d.card.kind === "card" ? "回顧一張卡片" : "回顧一篇 Wiki"}>
            <a href={obsidianUrl(vaultName, d.card.path)} className="text-[14px] hover:text-[rgb(94_203_255)]">{d.card.title}</a>
            <p className="text-[11.5px] text-[rgb(219_232_255/0.45)]">挑一則一陣子沒碰的，看看現在會怎麼想。</p>
          </Block>
        )}
        {comp.length > 0 && (
          <Block code="WATCHLIST" title="追蹤公司" link={href({ view: "company" })}>
            {comp.map((c) => (
              <div key={c.id}>
                <a href={href({ view: "company", id: c.id })} className="text-[12.5px] text-[rgb(94_203_255)] hover:text-white">{c.label}</a>
                {c.items.map((i, k) => <p key={k} className="text-[12.5px]"><span className="text-[rgb(219_232_255/0.5)]">{i.kind}</span> {i.text}</p>)}
              </div>
            ))}
          </Block>
        )}
        {d.paper && (
          <Block code="PAPER" title="模擬帳戶" link={href({ view: "paper" })}>
            <p className="font-mono">{d.paper.total.toLocaleString()} 元
              <span className={cn("ml-2", d.paper.change > 0 ? "text-[#ff7a86]" : d.paper.change < 0 ? "text-[#3ee09a]" : "")}>{d.paper.change >= 0 ? "+" : ""}{d.paper.change.toLocaleString()}</span>
            </p>
            <p className="text-[12px] text-[rgb(219_232_255/0.55)]">累計 {(d.paper.return * 100).toFixed(2)}% · 持股 {d.paper.positions} 檔</p>
          </Block>
        )}
        {d.news.length > 0 && (
          <Block code="AUTO NEWS" title="車壇頭條" link={href({ view: "carnews" })}>
            {d.news.map((n) => <p key={n.link} className="truncate"><a href={n.link} target="_blank" rel="noreferrer" className="hover:text-[rgb(94_203_255)]" title={n.title}>{n.title}</a></p>)}
          </Block>
        )}
        {d.rules.length > 0 && (
          <Block code="REWARDS" title="除了每日筆記，這些也會加經驗值">
            {d.rules.map((r) => <p key={r.what} className="text-[12.5px]">{r.what}<span className="text-[rgb(219_232_255/0.5)]"> — {r.reward}</span></p>)}
          </Block>
        )}
      </div>
      <p className="mt-3 text-[11px] text-[rgb(219_232_255/0.35)]">從各區資料整理，{d.generated.slice(11, 16)} 更新。寫進每日筆記只會更新「## 今日簡報」這一段。</p>
    </Win>
  )
}
