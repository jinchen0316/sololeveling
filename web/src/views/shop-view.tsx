import { useState } from "react"
import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Gold, Win } from "@/components/world-ui"
import type { ShopItem } from "@/lib/api"
import { timeAgo } from "@/lib/format"
import { useWorld } from "@/lib/world"

export function ShopView() {
  const { w, act } = useWorld()
  const [editing, setEditing] = useState<ShopItem[] | null>(null)
  if (!w) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>

  const system = w.shop.filter((i) => i.kind === "consumable")
  const rewards = w.shop.filter((i) => i.kind === "reward")
  const bag = system.filter((i) => (w.inventory[i.id] ?? 0) > 0)
  const buy = (i: ShopItem) => confirm(`用 ${i.price} 金幣購買「${i.name}」？`) && act("buy", { id: i.id }, `購買：${i.name}`)

  const Row = ({ i }: { i: ShopItem }) => (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px]">{i.name}</p>
        <p className="text-[12px] text-[rgb(219_232_255/0.55)]">{i.desc}</p>
      </div>
      <Gold value={i.price} className="text-[13px]" />
      <Button size="xs" variant={w.gold >= i.price ? "default" : "ghost"} disabled={w.gold < i.price} onClick={() => buy(i)}>購買</Button>
    </li>
  )

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <div className="sys-window flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <span className="sys-label">gold</span>
          <Gold value={w.gold} className="text-[26px] font-semibold" />
          <span className="text-[12.5px] text-[rgb(219_232_255/0.55)]">
            累積獲得 {w.gold_detail.earned.toLocaleString()} · 花費 {w.gold_detail.spent.toLocaleString()} · 懲罰 {w.gold_detail.penalty.toLocaleString()}
            {w.discount > 0 && ` · 議價 -${Math.round(w.discount * 100)}%`}
          </span>
          <span className="flex-1" />
          <span className="text-[12px] text-[rgb(219_232_255/0.5)]">
            每個每日任務 +{w.rules.quest_gold}、全部完成 +{w.rules.clear_gold}、每升一級 +{w.rules.level_gold}、錯過一天 −{w.rules.penalty_gold}
          </span>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Win code="SYSTEM SHOP" title="系統道具">
            <ul className="divide-y divide-[rgb(94_203_255/0.15)]">{system.map((i) => <Row key={i.id} i={i} />)}</ul>
          </Win>

          <Win
            code="REWARDS"
            title="自訂獎勵"
            aside={
              <button type="button" className="sys-label hover:text-white" onClick={() => setEditing(editing ? null : w.rewards.map((r) => ({ ...r })))}>
                {editing ? "cancel" : "edit"}
              </button>
            }
          >
            {editing ? (
              <div className="space-y-2">
                {editing.map((r, i) => (
                  <div key={r.id} className="flex gap-2">
                    <input className="hud-input min-w-0 flex-1" value={r.name} onChange={(e) => setEditing(editing.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    <input type="number" className="hud-input w-24" value={r.price} onChange={(e) => setEditing(editing.map((x, j) => (j === i ? { ...x, price: Number(e.target.value) } : x)))} />
                    <button type="button" aria-label="刪除" className="hud-icon" onClick={() => setEditing(editing.filter((_, j) => j !== i))}><TrashIcon className="size-4" /></button>
                  </div>
                ))}
                <div className="flex justify-between pt-1">
                  <Button size="xs" variant="ghost" onClick={() => setEditing([...editing, { id: "", name: "新的獎勵", price: 200, kind: "reward", desc: "" }])}>
                    <PlusIcon />
                    新增
                  </Button>
                  <Button size="xs" onClick={() => act("rewards", { rewards: editing }, "獎勵清單已更新").then(() => setEditing(null))}>儲存</Button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-[12px] text-[rgb(219_232_255/0.55)]">把現實生活中的獎勵標上價格，用努力賺來的金幣兌換。</p>
                <ul className="divide-y divide-[rgb(94_203_255/0.15)]">{rewards.map((i) => <Row key={i.id} i={i} />)}</ul>
              </>
            )}
          </Win>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Win code="INVENTORY" title="背包">
            {bag.length ? (
              <ul className="space-y-2">
                {bag.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 text-[13.5px]">
                    <span className="flex-1">{i.name} <span className="font-mono text-[rgb(219_232_255/0.6)]">×{w.inventory[i.id]}</span></span>
                    {i.id === "xp_boost" ? (
                      <Button size="xs" disabled={w.boost_today} onClick={() => act("use", { id: i.id }, "使用經驗藥水：今天經驗 ×1.5")}>
                        {w.boost_today ? "今天已生效" : "使用"}
                      </Button>
                    ) : (
                      <span className="text-[12px] text-[rgb(219_232_255/0.5)]">自動使用</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[rgb(219_232_255/0.5)]">背包是空的。</p>
            )}
          </Win>

          <Win code="RECEIPTS" title="購買紀錄">
            {w.purchases.length ? (
              <ul className="space-y-1.5">
                {w.purchases.map((p) => (
                  <li key={p.id} className="flex gap-3 text-[13px]">
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <Gold value={p.price} className="text-[12px]" />
                    <span className="text-[12px] text-[rgb(219_232_255/0.45)]">{timeAgo(p.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-[rgb(219_232_255/0.5)]">還沒有買過東西。</p>
            )}
          </Win>
        </div>
      </div>
    </div>
  )
}
