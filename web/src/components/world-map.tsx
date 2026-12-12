import { useEffect, useMemo, useRef, useState } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import { CheckIcon, MapPinIcon, PaperPlaneRightIcon, XIcon } from "@phosphor-icons/react"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Gold, Win } from "@/components/world-ui"
import type { Place, World } from "@/lib/api"
import { cn } from "@/lib/utils"

const COLOR: Record<string, string> = {
  旅遊: "#a882ff", 運動: "#ff7a6b", 學習: "#5ecbff", 創作: "#ffc861", 社交: "#6fe6a6", 工作: "#ffa45c", 其他: "#c3d2ea",
}

function pinIcon(p: Place, active: boolean) {
  const c = COLOR[p.category] ?? COLOR.其他
  const done = p.status === "done"
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<span class="map-pin${done ? " done" : ""}${active ? " active" : ""}" style="--pc:${c}"><i></i></span>`,
  })
}

/** 世界地圖: say where you'll go and what you'll do there; it becomes a pin. */
export function WorldMap({ w, act }: { w: World; act: (action: string, body: object, success?: string) => Promise<World | null> }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const [text, setText] = useState("")
  const [adding, setAdding] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const [show, setShow] = useState<"all" | "planned" | "done">("all")

  const places = useMemo(() => w.places.filter((p) => show === "all" || p.status === show), [w.places, show])

  useEffect(() => {
    if (!el.current || map.current) return
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, worldCopyJump: true }).setView([23.7, 121], 7)
    // Standard OpenStreetMap tiles, darkened with a CSS filter (.hud-map) to match the system window.
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    return () => {
      m.remove()
      map.current = null
    }
  }, [])

  // Redraw pins, and frame them the first time there are any.
  const framed = useRef(false)
  useEffect(() => {
    const m = map.current
    const g = layer.current
    if (!m || !g) return
    g.clearLayers()
    for (const p of places) {
      L.marker([p.lat, p.lon], { icon: pinIcon(p, p.id === focus) })
        .bindTooltip(`<b>${p.label}</b>${p.action ? `<br>${p.action}` : ""}${p.date ? `<br>${p.date}` : ""}`, { direction: "top", offset: [0, -10] })
        .on("click", () => setFocus(p.id))
        .addTo(g)
    }
    if (!framed.current && places.length) {
      framed.current = true
      m.fitBounds(L.latLngBounds(places.map((p) => [p.lat, p.lon] as [number, number])).pad(0.3), { maxZoom: 12 })
    }
  }, [places, focus])

  const fly = (p: Place) => {
    setFocus(p.id)
    map.current?.flyTo([p.lat, p.lon], 13, { duration: 0.8 })
  }

  const add = async () => {
    const t = text.trim()
    if (!t) return
    setAdding(true)
    const next = await act("place", { text: t })
    setAdding(false)
    if (next) {
      setText("")
      const p = next.places[next.places.length - 1]
      if (p) {
        setShow("all")
        setTimeout(() => fly(p), 50)
      }
    }
  }

  const planned = w.places.filter((p) => p.status === "planned")
  const done = w.places.filter((p) => p.status === "done")
  const tab = (on: boolean) => cn("h-7 px-2.5 text-[12.5px] transition-colors", on ? "bg-[rgb(94_203_255/0.15)] text-white" : "text-[rgb(219_232_255/0.6)] hover:text-white")

  return (
    <Win code="WORLD MAP" title="世界地圖">
      <div className="-mx-5 -mb-5 grid border-t border-[rgb(94_203_255/0.2)] lg:grid-cols-[1fr_340px]">
        <div className="relative min-h-[420px]">
          <div ref={el} className="hud-map absolute inset-0" />
        </div>

        <div className="flex min-h-0 flex-col border-l border-[rgb(94_203_255/0.2)]">
          <form
            className="border-b border-[rgb(94_203_255/0.2)] p-4"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <label className="sys-label">在哪裡、要做什麼</label>
            <div className="mt-2 flex gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="例如：下週六去京都清水寺賞楓"
                className="hud-input h-9 min-w-0 flex-1"
                disabled={adding}
              />
              <Button type="submit" size="sm" className="h-9" disabled={!text.trim() || adding} aria-label="標上地圖">
                <PaperPlaneRightIcon />
              </Button>
            </div>
            {adding ? (
              <p className="mt-2 flex items-center gap-2 text-[12px] text-[rgb(219_232_255/0.65)]">
                <ThinkingOrb state="searching" size={20} theme="auto" />
                正在找地點…
              </p>
            ) : (
              <p className="mt-2 text-[11.5px] leading-relaxed text-[rgb(219_232_255/0.45)]">
                系統會判斷地點、要做的事和日期，標在地圖上。完成後按 ✓ 領獎勵。每日筆記寫「- 旅遊：京都：清水寺」也會自動標上去。
              </p>
            )}
          </form>

          <div className="flex gap-1 px-4 pt-3">
            <button type="button" className={tab(show === "all")} onClick={() => setShow("all")}>全部 {w.places.length}</button>
            <button type="button" className={tab(show === "planned")} onClick={() => setShow("planned")}>計畫 {planned.length}</button>
            <button type="button" className={tab(show === "done")} onClick={() => setShow("done")}>去過 {done.length}</button>
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3 lg:max-h-[300px]">
            {places.length === 0 && <li className="px-1 py-2 text-[12.5px] text-[rgb(219_232_255/0.45)]">還沒有地點。說說你想去哪裡、做什麼。</li>}
            {places
              .slice()
              .sort((a, b) => (a.status === b.status ? (a.date ?? "9").localeCompare(b.date ?? "9") : a.status === "planned" ? -1 : 1))
              .map((p) => {
                const r = w.place_categories[p.category]
                return (
                  <li key={p.id} className={cn("hud-slot flex items-start gap-2 px-2.5 py-2", focus === p.id && "on")}>
                    <button type="button" onClick={() => fly(p)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                      <MapPinIcon weight={p.status === "done" ? "fill" : "regular"} className="mt-0.5 size-4 shrink-0" style={{ color: COLOR[p.category] }} />
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px]">{p.label}</span>
                        <span className="block truncate text-[11.5px] text-[rgb(219_232_255/0.55)]">
                          {p.category}{p.action ? ` · ${p.action}` : ""}{p.date ? ` · ${p.date.slice(5).replace("-", "/")}` : ""}
                        </span>
                      </span>
                    </button>
                    {p.status === "planned" ? (
                      <span className="flex shrink-0 gap-1">
                        <button type="button" className="hud-icon !size-6" title={`完成：+${r?.xp ?? 0} ${r?.stat ?? ""} 經驗、+${r?.gold ?? 0} 金幣`}
                          onClick={() => act("place_done", { id: p.id }, `抵達「${p.label}」：+${r?.xp} ${r?.stat} 經驗`)}>
                          <CheckIcon className="size-3.5" />
                        </button>
                        <button type="button" className="hud-icon !size-6" title="取消" onClick={() => act("place_cancel", { id: p.id })}>
                          <XIcon className="size-3.5" />
                        </button>
                      </span>
                    ) : (
                      <span className="shrink-0 text-[11px] text-[rgb(140_230_180)]">{p.logged ? "日記" : "已完成"}</span>
                    )}
                  </li>
                )
              })}
          </ul>
          <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-[rgb(94_203_255/0.2)] px-4 py-3 text-[11px] text-[rgb(219_232_255/0.55)]">
            {Object.entries(w.place_categories).map(([k, v]) => (
              <span key={k} title={`完成 +${v.xp} ${v.stat} 經驗`}>
                <i className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: COLOR[k] }} />
                {k}→{v.stat}
              </span>
            ))}
            <span className="ml-auto">完成旅遊 <Gold value={w.place_categories.旅遊?.gold ?? 0} /></span>
          </div>
        </div>
      </div>
    </Win>
  )
}
