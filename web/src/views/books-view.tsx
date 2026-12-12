import { useCallback, useEffect, useMemo, useState } from "react"
import { BookOpenIcon, BooksIcon, MagnifyingGlassIcon, PlusIcon, SparkleIcon, StarIcon, TrashIcon, XIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Win } from "@/components/world-ui"
import { api, type Book, type BookRec, type BooksData, type BookStatus } from "@/lib/api"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

const ORDER: BookStatus[] = ["reading", "unread", "done", "wish"]
const TONE: Record<BookStatus, string> = {
  reading: "text-[rgb(94_203_255)] border-[rgb(94_203_255/0.6)]",
  unread: "text-[rgb(219_232_255/0.75)] border-[rgb(219_232_255/0.3)]",
  done: "text-[rgb(140_230_180)] border-[rgb(140_230_180/0.55)]",
  wish: "text-[rgb(255_210_120)] border-[rgb(255_210_120/0.55)]",
}
const GROUP_NOTE: Record<BookRec["group"], string> = {
  延伸: "和你讀過、喜歡的同一路線",
  補強: "支撐你正在學、正在做的事",
  跨界: "你還沒碰過，但應該會喜歡",
}

function hue(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % 360
}

/** The real cover when the lookup found one; otherwise a generated one in the HUD palette. */
function Cover({ title, author, src, mini, className }: { title: string; author?: string; src?: string; mini?: boolean; className?: string }) {
  const [state, setState] = useState<"loading" | "ok" | "bad">("loading")
  const h = hue(title)
  // The generated cover sits underneath, so slow cover servers never leave a blank box.
  return (
    <div
      className={cn("relative flex aspect-[2/3] w-full flex-col justify-between overflow-hidden", mini ? "p-1" : "p-2.5", className)}
      style={{ background: `linear-gradient(160deg, hsl(${h} 45% 24%), hsl(${(h + 40) % 360} 50% 11%))` }}
      aria-label={`《${title}》`}
    >
      <span className={cn("absolute inset-y-0 w-px bg-white/15", mini ? "left-0.5" : "left-1.5")} />
      {!mini && <span className="line-clamp-4 pl-2 text-[13px] leading-snug font-semibold text-white/90">{title}</span>}
      {!mini && author && <span className="line-clamp-2 pl-2 text-[10.5px] text-white/55">{author}</span>}
      {src && state !== "bad" && (
        <img src={src} alt={`《${title}》封面`} loading="lazy" onLoad={() => setState("ok")} onError={() => setState("bad")}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-300", state === "ok" ? "opacity-100" : "opacity-0")} />
      )}
    </div>
  )
}

function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n === value ? 0 : n)} aria-label={`${n} 星`}
          className={cn(n <= value ? "text-[rgb(255_210_120)]" : "text-[rgb(219_232_255/0.25)]", onChange && "hover:text-[rgb(255_210_120)]")}>
          <StarIcon weight={n <= value ? "fill" : "regular"} className="size-4" />
        </button>
      ))}
    </span>
  )
}

export function BooksView({ busy }: { busy: boolean }) {
  const [d, setD] = useState<BooksData | null>(null)
  const [filter, setFilter] = useState<BookStatus | "all">("all")
  const [q, setQ] = useState("")
  const [form, setForm] = useState({ title: "", author: "", status: "unread" as BookStatus })
  const [bulk, setBulk] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)

  const load = useCallback(() => api.books().then(setD, (e: Error) => toast.error("無法讀取書架", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  // Covers are looked up in the background after adding; check back a couple of times.
  const later = () => [4000, 12000].forEach((ms) => setTimeout(load, ms))

  const act = async (action: string, body: object, ok?: string) => {
    try {
      const next = await api.booksAction(action, body)
      setD(next)
      if (ok) notify(ok)
      return true
    } catch (e) {
      toast.error((e as Error).message)
      return false
    }
  }

  const add = async () => {
    if (!form.title.trim()) return
    if (await act("add", form, `已加入書架：《${form.title.trim()}》`)) {
      setForm({ ...form, title: "", author: "" })
      later()
    }
  }
  const addBulk = async () => {
    if (!bulk?.trim()) return
    const before = d?.books.length ?? 0
    try {
      const next = await api.booksAction("bulk", { text: bulk, status: form.status })
      setD(next)
      notify(`加入 ${next.books.length - before} 本書`, "重複的書會自動略過")
      setBulk(null)
      later()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const recommend = async () => {
    setThinking(true)
    await act("recommend", {}, "推薦書單完成")
    setThinking(false)
    later()
  }

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase()
    return (d?.books ?? [])
      .filter((b) => filter === "all" || b.status === filter)
      .filter((b) => !k || `${b.title} ${b.author} ${b.tags.join(" ")}`.toLowerCase().includes(k))
      .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.added.localeCompare(a.added))
  }, [d, filter, q])

  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const owned = d.books.length - d.counts.wish
  const book = d.books.find((b) => b.id === open) ?? null
  const byId = Object.fromEntries(d.books.map((b) => [b.id, b]))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1400px] gap-4 px-4 py-4 sm:px-6 xl:grid-cols-[minmax(0,1fr)_480px]">
        <Win code="BOOKSHELF" title={`我的書架 · ${owned} 本`}
          aside={<span className="font-mono text-[12px] text-[rgb(219_232_255/0.55)]">在讀 {d.counts.reading} · 未讀 {d.counts.unread} · 讀完 {d.counts.done} · 想買 {d.counts.wish}</span>}>
          {/* add */}
          <div className="flex flex-wrap gap-2">
            <input className="hud-input min-w-[12em] flex-[2]" placeholder="書名" value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
            <input className="hud-input min-w-[8em] flex-1" placeholder="作者（可省略）" value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
            <select className="hud-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BookStatus })}>
              {ORDER.map((s) => <option key={s} value={s}>{d.statuses[s]}</option>)}
            </select>
            <Button size="sm" onClick={add} disabled={!form.title.trim()}><PlusIcon />加入</Button>
            <button type="button" onClick={() => setBulk(bulk === null ? "" : null)} className="text-[12.5px] text-[rgb(219_232_255/0.55)] hover:text-white">
              {bulk === null ? "一次貼上多本" : "收起"}
            </button>
          </div>
          {bulk !== null && (
            <div className="mt-3 space-y-2">
              <textarea className="hud-input h-32 w-full resize-y" value={bulk} onChange={(e) => setBulk(e.target.value)}
                placeholder={"一行一本，作者用 / 隔開，例如：\n原子習慣 / James Clear\n人類大歷史 / 哈拉瑞\n快思慢想"} />
              <div className="flex items-center justify-end gap-2 text-[12px] text-[rgb(219_232_255/0.55)]">
                全部標為「{d.statuses[form.status]}」
                <Button size="sm" onClick={addBulk} disabled={!bulk.trim()}>加入全部</Button>
              </div>
            </div>
          )}

          {/* filter */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[rgb(94_203_255/0.2)] pt-3">
            {(["all", ...ORDER] as const).map((s) => (
              <button key={s} type="button" onClick={() => setFilter(s)} className={cn("hud-slot px-3 py-1 text-[12.5px]", filter === s && "on")}>
                {s === "all" ? `全部 ${d.books.length}` : `${d.statuses[s]} ${d.counts[s]}`}
              </button>
            ))}
            <span className="flex-1" />
            <label className="flex items-center gap-1.5">
              <MagnifyingGlassIcon className="size-4 text-[rgb(219_232_255/0.5)]" />
              <input className="hud-input w-40 py-1 text-[12.5px]" placeholder="搜尋書名、作者" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>

          {/* shelf */}
          {shown.length ? (
            <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-x-4 gap-y-5">
              {shown.map((b) => (
                <button key={b.id} type="button" onClick={() => setOpen(b.id)} className="group text-left">
                  <div className={cn("border transition-transform group-hover:-translate-y-1", b.status === "wish" ? "border-dashed border-[rgb(255_210_120/0.5)] opacity-75" : "border-[rgb(94_203_255/0.2)]")}>
                    <Cover title={b.title} author={b.author} src={b.cover} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-[13px] leading-snug">{b.title}</p>
                  <p className="truncate text-[11.5px] text-[rgb(219_232_255/0.5)]">{b.author || "—"}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className={cn("border px-1.5 text-[10.5px]", TONE[b.status])}>{d.statuses[b.status]}</span>
                    {b.rating > 0 && <span className="font-mono text-[11px] text-[rgb(255_210_120)]">★{b.rating}</span>}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="py-14 text-center">
              <BooksIcon className="mx-auto size-10 text-[rgb(94_203_255/0.6)]" />
              <p className="mt-3 text-[15px]">{d.books.length ? "沒有符合的書" : "書架還是空的"}</p>
              {!d.books.length && (
                <p className="mx-auto mt-1 max-w-[46ch] text-[13px] text-[rgb(219_232_255/0.6)]">
                  把家裡的實體書加進來：上面一次加一本，或用「一次貼上多本」整批貼。讀完的書給個評分、寫一句心得，推薦會更準。
                </p>
              )}
            </div>
          )}
        </Win>

        <Recs d={d} byId={byId} thinking={thinking} busy={busy} onRecommend={recommend} onOpen={setOpen}
          onAct={(id, action, title) => act("rec", { id, action }, action === "dismiss" ? undefined : action === "wish" ? `已加入想買：《${title}》` : `已加入書架：《${title}》`)} />
      </div>

      <Sheet open={Boolean(book)} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-[440px]">
          {book && <BookDetail key={book.id} b={book} statuses={d.statuses} onAct={act} onClose={() => setOpen(null)} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function BookDetail({ b, statuses, onAct, onClose }: {
  b: Book
  statuses: Record<BookStatus, string>
  onAct: (action: string, body: object, ok?: string) => Promise<boolean>
  onClose: () => void
}) {
  const [note, setNote] = useState(b.note)
  const [author, setAuthor] = useState(b.author)
  const set = (fields: Partial<Book>) => onAct("update", { id: b.id, fields })
  return (
    <div className="p-6">
      <div className="flex gap-4">
        <div className="w-28 shrink-0 border border-[rgb(94_203_255/0.25)]"><Cover title={b.title} author={b.author} src={b.cover} /></div>
        <div className="min-w-0">
          <p className="sys-glow-text text-[19px] leading-snug font-semibold">{b.title}</p>
          <input className="hud-input mt-2 w-full py-1 text-[13px]" placeholder="作者" value={author}
            onChange={(e) => setAuthor(e.target.value)} onBlur={() => author !== b.author && set({ author })} />
          <p className="mt-2 font-mono text-[11.5px] text-[rgb(219_232_255/0.5)]">
            {[b.year, b.pages ? `${b.pages} 頁` : "", b.isbn].filter(Boolean).join(" · ") || "沒有找到出版資料"}
          </p>
          {!b.cover && (
            <button type="button" onClick={() => onAct("lookup", { id: b.id }).then(() => undefined)} className="mt-1 text-[12px] text-[rgb(94_203_255)] hover:text-white">
              重新查詢封面與資料
            </button>
          )}
        </div>
      </div>

      <p className="sys-label mt-6 mb-2">status</p>
      <div className="grid grid-cols-4 gap-1.5">
        {ORDER.map((s) => (
          <button key={s} type="button" onClick={() => set({ status: s })} className={cn("hud-slot py-1.5 text-[13px]", b.status === s && "on")}>{statuses[s]}</button>
        ))}
      </div>
      {b.finished && <p className="mt-1.5 text-[11.5px] text-[rgb(219_232_255/0.5)]">{b.finished} 讀完</p>}

      <p className="sys-label mt-5 mb-2">rating</p>
      <Stars value={b.rating} onChange={(rating) => set({ rating })} />

      <p className="sys-label mt-5 mb-2">一句心得</p>
      <textarea className="hud-input h-24 w-full resize-y text-[13.5px]" value={note} onChange={(e) => setNote(e.target.value)}
        onBlur={() => note !== b.note && set({ note })} placeholder="這本書對你最重要的一句話是什麼？推薦會參考它。" />

      {b.description && (
        <>
          <p className="sys-label mt-5 mb-2">簡介</p>
          <p className="text-[13px] leading-relaxed text-[rgb(219_232_255/0.7)]">{b.description}</p>
        </>
      )}

      <div className="mt-8 flex items-center justify-between border-t border-[rgb(94_203_255/0.2)] pt-4">
        <button type="button" onClick={() => confirm(`把《${b.title}》從書架移除？`) && onAct("remove", { id: b.id }).then(onClose)}
          className="flex items-center gap-1.5 text-[12.5px] text-[rgb(255_150_150/0.8)] hover:text-[rgb(255_150_150)]">
          <TrashIcon className="size-4" />從書架移除
        </button>
        <button type="button" onClick={onClose} className="hud-icon" aria-label="關閉"><XIcon className="size-4" /></button>
      </div>
    </div>
  )
}

function Recs({ d, byId, thinking, busy, onRecommend, onOpen, onAct }: {
  d: BooksData
  byId: Record<string, Book>
  thinking: boolean
  busy: boolean
  onRecommend: () => void
  onOpen: (id: string) => void
  onAct: (id: string, action: "wish" | "own" | "dismiss", title: string) => void
}) {
  const r = d.recs
  const groups = (["延伸", "補強", "跨界"] as const).map((g) => ({ g, items: (r?.items ?? []).filter((x) => x.group === g) })).filter((x) => x.items.length)
  return (
    <Win code="READING LIST" title="AI 選書" className="self-start"
      aside={r && <span className="font-mono text-[11px] text-[rgb(219_232_255/0.45)]">{r.at.slice(5, 16).replace("T", " ")}</span>}>
      <p className="text-[12.5px] leading-relaxed text-[rgb(219_232_255/0.6)]">
        根據你的書架、評分與心得、自己寫的筆記和卡片、Wiki 主題、知識地圖進度和追蹤的電子報來推薦。每本都會說是因為哪本書或哪篇筆記。
      </p>
      <Button className="mt-3 w-full" onClick={onRecommend} disabled={thinking || busy}>
        {thinking ? <ThinkingOrb state="searching" size={20} theme="auto" /> : <SparkleIcon />}
        {thinking ? "正在讀你的資料、挑書…（約 1 分鐘）" : r ? "重新推薦" : "依我的資料推薦"}
      </Button>

      {r && (
        <div className="mt-5 space-y-5">
          {r.profile && <p className="border-l-2 border-[rgb(94_203_255/0.6)] pl-3 text-[13.5px] leading-relaxed">{r.profile}</p>}

          {r.from_shelf.some((x) => byId[x.id]) && (
            <div>
              <p className="sys-label mb-2 flex items-center gap-1.5"><BookOpenIcon className="size-3.5" />先讀你書架上的</p>
              <ul className="space-y-2">
                {r.from_shelf.filter((x) => byId[x.id]).map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => onOpen(x.id)} className="hud-slot flex w-full gap-3 p-2.5 text-left">
                      <div className="w-9 shrink-0"><Cover mini title={byId[x.id].title} src={byId[x.id].cover} /></div>
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-medium">《{byId[x.id].title}》</span>
                        <span className="mt-0.5 block text-[12px] leading-relaxed text-[rgb(219_232_255/0.65)]">{x.why}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {groups.map(({ g, items }) => (
            <div key={g}>
              <p className="mb-2 flex items-baseline gap-2"><span className="sys-label">{g}</span><span className="text-[11.5px] text-[rgb(219_232_255/0.45)]">{GROUP_NOTE[g]}</span></p>
              <ul className="space-y-3">
                {items.map((x) => (
                  <li key={x.id} className="flex gap-3 border border-[rgb(94_203_255/0.18)] p-3">
                    <div className="w-16 shrink-0"><Cover title={x.title} author={x.author} src={x.cover} /></div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] leading-snug font-semibold">《{x.title}》</p>
                      <p className="mt-0.5 text-[11.5px] text-[rgb(219_232_255/0.5)]">
                        {[x.original_title && x.original_title !== x.title ? x.original_title : "", x.author, x.year, x.level].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-[rgb(219_232_255/0.78)]">{x.why}</p>
                      {x.because.length > 0 && (
                        <p className="mt-1.5 flex flex-wrap gap-1">
                          {x.because.map((c) => <span key={c} className="sys-badge px-1.5 py-0.5 text-[10.5px]">因為 {c}</span>)}
                        </p>
                      )}
                      <div className="mt-2 flex gap-3 text-[12px]">
                        <button type="button" onClick={() => onAct(x.id, "wish", x.title)} className="text-[rgb(255_210_120)] hover:text-white">＋想買</button>
                        <button type="button" onClick={() => onAct(x.id, "own", x.title)} className="text-[rgb(94_203_255)] hover:text-white">我有這本</button>
                        <span className="flex-1" />
                        <button type="button" onClick={() => onAct(x.id, "dismiss", x.title)} className="text-[rgb(219_232_255/0.45)] hover:text-white">不感興趣</button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!groups.length && <p className="text-[12.5px] text-[rgb(219_232_255/0.5)]">這批推薦都處理完了。按「重新推薦」再挑一批。</p>}
        </div>
      )}
    </Win>
  )
}
