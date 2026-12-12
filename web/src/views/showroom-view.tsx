import { lazy, Suspense, useMemo, useState } from "react"
import { CarProfileIcon, CheckCircleIcon, LockSimpleIcon, WineIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Gold, Win } from "@/components/world-ui"
import type { ShopItem } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useWorld } from "@/lib/world"

const Showroom3D = lazy(() => import("@/components/showroom-3d")) // three.js only loads on this page

const RARITY: Record<string, string> = {
  N: "text-[rgb(219_232_255/0.7)] border-[rgb(219_232_255/0.35)]",
  R: "text-[rgb(94_203_255)] border-[rgb(94_203_255/0.6)]",
  SR: "text-[rgb(190_150_255)] border-[rgb(190_150_255/0.6)]",
  SSR: "text-[rgb(255_210_120)] border-[rgb(255_210_120/0.7)]",
}

/** 收藏室: virtual car models and bottles bought with gold, each shown in 3D on a turning display stand. */
export function ShowroomView() {
  const { w, act } = useWorld()
  const [cat, setCat] = useState<"car" | "drink">("car")
  const [onlyOwned, setOnlyOwned] = useState(false)
  const [sel, setSel] = useState<string | null>(null)

  const all = useMemo(() => (w?.shop ?? []).filter((i) => i.kind === "collectible"), [w])
  const list = all.filter((i) => i.cat === cat && (!onlyOwned || i.owned))
  const item: ShopItem | undefined = all.find((i) => i.id === sel) ?? list.find((i) => i.owned) ?? list[0]

  if (!w) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  const owned = (c: "car" | "drink") => all.filter((i) => i.cat === c && i.owned).length
  const total = (c: "car" | "drink") => all.filter((i) => i.cat === c).length

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1400px] gap-4 px-4 py-4 sm:px-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Win code="SHOWROOM" title={item ? item.name : "收藏室"} aside={<span className="font-mono text-[12.5px]"><Gold value={w.gold} /></span>}>
          <div className="relative h-[min(62vh,560px)] min-h-[320px] overflow-hidden border border-[rgb(94_203_255/0.2)]">
            {item && (
              <Suspense fallback={<div className="grid size-full place-items-center text-[13px] text-[rgb(219_232_255/0.5)]">展示台啟動中…</div>}>
                <Showroom3D cat={item.cat!} model={item.model!} owned={Boolean(item.owned)} />
              </Suspense>
            )}
            {item && !item.owned && (
              <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 border border-[rgb(94_203_255/0.5)] bg-[rgb(6_16_32/0.8)] px-2.5 py-1 text-[12px] text-[rgb(94_203_255)]">
                <LockSimpleIcon className="size-3.5" />全像預覽 · 購買後顯示實體
              </div>
            )}
            <p className="pointer-events-none absolute right-3 bottom-2 text-[11px] text-[rgb(219_232_255/0.4)]">拖曳旋轉視角 · 滾輪縮放</p>
          </div>
          {item && (
            <div className="mt-4 flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className={cn("border px-1.5 font-mono text-[11px]", RARITY[item.rarity ?? "N"])}>{item.rarity}</span>
                  <span className="sys-glow-text text-[20px] font-semibold">{item.name}</span>
                </p>
                <p className="mt-1 text-[13.5px] text-[rgb(219_232_255/0.75)]">{item.desc}</p>
              </div>
              {item.owned ? (
                <span className="flex items-center gap-1.5 text-[14px] text-[rgb(140_230_180)]"><CheckCircleIcon weight="fill" className="size-5" />已收藏</span>
              ) : (
                <Button onClick={() => act("buy", { id: item.id }, `收藏了「${item.name}」`)} disabled={w.gold < item.price}>
                  購買 <Gold value={item.price} />
                </Button>
              )}
            </div>
          )}
        </Win>

        <Win code="COLLECTION" title="收藏品">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["car", "drink"] as const).map((c) => (
              <button key={c} type="button" onClick={() => { setCat(c); setSel(null) }} className={cn("hud-slot flex items-center gap-1.5 px-3 py-1 text-[13px]", cat === c && "on")}>
                {c === "car" ? <CarProfileIcon className="size-4" /> : <WineIcon className="size-4" />}
                {c === "car" ? "車模" : "酒款"} <span className="font-mono text-[11px] opacity-70">{owned(c)}/{total(c)}</span>
              </button>
            ))}
            <span className="flex-1" />
            <button type="button" onClick={() => setOnlyOwned((v) => !v)} className={cn("hud-slot px-2.5 py-1 text-[12px]", onlyOwned && "on")}>只看已收藏</button>
          </div>
          <ul className="mt-3 space-y-1">
            {list.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => setSel(i.id)} className={cn("hud-slot flex w-full items-center gap-3 px-3 py-2 text-left", item?.id === i.id && "on")}>
                  <span className={cn("w-10 shrink-0 border text-center font-mono text-[10.5px]", RARITY[i.rarity ?? "N"])}>{i.rarity}</span>
                  <span className="min-w-0 flex-1 truncate text-[13.5px]">{i.name}</span>
                  {i.owned ? <CheckCircleIcon weight="fill" className="size-4 text-[rgb(140_230_180)]" /> : <Gold value={i.price} className="text-[12px]" />}
                </button>
              </li>
            ))}
            {!list.length && <li className="py-6 text-center text-[13px] text-[rgb(219_232_255/0.5)]">還沒有收藏。挑一個喜歡的買下來吧。</li>}
          </ul>
          <p className="mt-4 text-[11px] leading-relaxed text-[rgb(219_232_255/0.35)]">
            收藏品是虛擬的，用完成任務賺的金幣購買，每件只能收藏一次。車模來自 Kenney Car Kit（CC0）。
          </p>
        </Win>
      </div>
    </div>
  )
}
