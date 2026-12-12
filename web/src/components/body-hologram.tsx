import { useRef, useState } from "react"
import type { Muscle } from "@/lib/api"
import { BACK, FRONT, OUTLINE_BACK, OUTLINE_FRONT, type Part } from "@/lib/anatomy-data"
import { cn } from "@/lib/utils"

/** What a muscle is and how to train it. `group` links it to the training data (vit.py GROUPS); null = info only. */
export type MuscleInfo = {
  name: string
  en: string
  group: string | null
  does: string
  train: string[]
  tip: string
}

export const MUSCLE_INFO: Record<string, MuscleInfo> = {
  chest: { name: "胸大肌", en: "Pectoralis major", group: "chest", does: "把手臂往前推、往身體中線夾。",
    train: ["槓鈴臥推 3–5 組 × 6–10 下", "上斜啞鈴臥推 3 × 8–12", "雙槓撐體（身體前傾）3 × 8–12", "繩索夾胸 3 × 12–15"],
    tip: "肩胛骨往後收、往下壓再推，肩膀不要往前聳。" },
  deltoids: { name: "三角肌", en: "Deltoids", group: "shoulders", does: "把手臂往前、往側邊、往後抬起；分前、中、後三束。",
    train: ["站姿槓鈴肩推 3 × 6–10", "啞鈴側平舉 3–4 × 12–15", "反向飛鳥（後束）3 × 15", "面拉 3 × 15"],
    tip: "側平舉用輕重量、慢慢放下；後束最常被忽略，推拉要平衡。" },
  biceps: { name: "肱二頭肌", en: "Biceps brachii", group: "biceps", does: "彎曲手肘、把前臂往外轉（掌心朝上）。",
    train: ["槓鈴彎舉 3 × 8–12", "上斜啞鈴彎舉 3 × 10–12", "錘式彎舉 3 × 10–12", "反手引體向上 3 × 力竭"],
    tip: "手肘固定在身體兩側，不要用身體甩。" },
  triceps: { name: "肱三頭肌", en: "Triceps brachii", group: "triceps", does: "伸直手肘；佔上臂肌肉約三分之二。",
    train: ["窄握臥推 3 × 6–10", "繩索下壓 3 × 12–15", "過頭啞鈴臂屈伸 3 × 10–12", "雙槓撐體（身體直立）3 × 8–12"],
    tip: "手臂舉過頭的動作才練得到長頭，手臂想變粗要練。" },
  forearm: { name: "前臂肌群", en: "Forearm flexors / extensors", group: "forearms", does: "握力、手腕彎曲與伸展。",
    train: ["農夫走路 3 × 30–40 公尺", "單槓懸吊 3 × 30–60 秒", "腕彎舉 3 × 15–20", "反握彎舉 3 × 12"],
    tip: "握力常是硬舉和引體向上的瓶頸，順便練就好。" },
  abs: { name: "腹直肌", en: "Rectus abdominis", group: "core", does: "讓軀幹往前彎，並在出力時穩住脊椎。",
    train: ["棒式 3 × 30–60 秒", "懸吊舉腿 3 × 8–12", "健腹輪 3 × 8–12", "死蟲式 3 × 10（每邊）"],
    tip: "先練「抵抗」彎曲的動作（棒式、健腹輪），再練捲腹。" },
  obliques: { name: "腹斜肌", en: "Obliques", group: "core", does: "讓軀幹旋轉、側彎，並抵抗旋轉。",
    train: ["側棒式 3 × 30–45 秒（每邊）", "Pallof 抗旋轉推 3 × 10（每邊）", "伐木式 3 × 12（每邊）", "單手提壺走 3 × 30 公尺"],
    tip: "抗旋轉比扭轉更安全，也更貼近日常用力。" },
  trapezius: { name: "斜方肌", en: "Trapezius", group: "traps", does: "聳肩、把肩胛骨往後收與往下壓。",
    train: ["槓鈴／啞鈴聳肩 3 × 10–15", "農夫走路 3 × 30–40 公尺", "槓鈴划船 3 × 8–10", "俯臥 Y 字上舉 3 × 12"],
    tip: "上斜方容易過度緊繃，中下斜方（Y 字上舉、面拉）更需要練。" },
  "upper-back": { name: "背闊肌與上背", en: "Latissimus dorsi / Rhomboids", group: "lats", does: "把手臂往下、往後拉；讓背變寬變厚。",
    train: ["引體向上 3–4 × 5–10", "滑輪下拉 3 × 10–12", "槓鈴划船 3 × 8–10", "單臂啞鈴划船 3 × 10（每邊）"],
    tip: "想像「用手肘去拉」，不是用手拉，背才出力。" },
  "lower-back": { name: "下背（豎脊肌）", en: "Erector spinae", group: "lower_back", does: "維持脊椎中立、把軀幹往後伸直。",
    train: ["羅馬尼亞硬舉 3 × 8–10", "背伸展（羅馬椅）3 × 12–15", "早安體前屈 3 × 10", "鳥狗式 3 × 10（每邊）"],
    tip: "整個動作背都保持平直，不要圓背；痠痛不等於有練到。" },
  gluteal: { name: "臀大肌", en: "Gluteus maximus", group: "glutes", does: "把髖往前推（髖伸展）、讓大腿往外轉；全身最大的肌肉。",
    train: ["槓鈴臀推 3–4 × 8–12", "深蹲 3–5 × 5–8", "羅馬尼亞硬舉 3 × 8–10", "保加利亞分腿蹲 3 × 8–10（每邊）"],
    tip: "臀推在頂端停一秒、夾緊臀部，不要用下背代償。" },
  quadriceps: { name: "股四頭肌", en: "Quadriceps", group: "quads", does: "伸直膝蓋；站起、上樓、跳躍的主力。",
    train: ["背蹲舉 3–5 × 5–8", "腿推 3 × 10–12", "保加利亞分腿蹲 3 × 8–10（每邊）", "腿伸展 3 × 12–15"],
    tip: "膝蓋方向跟腳尖一致，蹲到大腿至少與地面平行。" },
  hamstring: { name: "大腿後側（膕繩肌）", en: "Hamstrings", group: "hamstrings", does: "彎曲膝蓋、把髖往後伸；衝刺時最容易拉傷。",
    train: ["羅馬尼亞硬舉 3 × 8–10", "坐姿／俯臥腿彎舉 3 × 10–12", "北歐挺身 3 × 4–6", "早安體前屈 3 × 10"],
    tip: "北歐挺身能明顯降低拉傷風險，從小幅度開始。" },
  adductors: { name: "內收肌", en: "Adductors", group: "adductors", does: "把大腿往內夾，穩住骨盆。",
    train: ["相撲硬舉 3 × 6–8", "寬站距深蹲 3 × 8–10", "哥本哈根側棒式 3 × 20–30 秒", "內收機 3 × 12–15"],
    tip: "常被忽略；鼠蹊拉傷多半跟它不夠強有關。" },
  calves: { name: "小腿（腓腸肌、比目魚肌）", en: "Gastrocnemius / Soleus", group: "calves", does: "踮腳、跑跳時把身體往前推。",
    train: ["站姿提踵 4 × 10–15（直膝，練腓腸肌）", "坐姿提踵 3 × 15–20（彎膝，練比目魚肌）", "跳繩 3 × 1 分鐘", "單腳提踵 3 × 12（每邊）"],
    tip: "頂端停 1–2 秒、底部完整伸展，比做很多下有用。" },
  tibialis: { name: "脛前肌", en: "Tibialis anterior", group: null, does: "把腳尖往上勾，吸收落地衝擊。",
    train: ["靠牆勾腳尖 3 × 20", "腳跟走路 3 × 20 公尺", "倒退走 5 分鐘"],
    tip: "跑步的人練它能減少脛前疼痛。" },
  neck: { name: "頸部", en: "Neck", group: null, does: "支撐並轉動頭部。",
    train: ["頸部等長收縮（手抵額頭／後腦／側邊）3 × 10 秒", "輕重量頸部屈伸 2 × 15", "下巴內收 2 × 10"],
    tip: "動作慢、重量輕；久坐低頭的人很需要。" },
}

const STATUS_LABEL: Record<Muscle["status"], string> = { recovering: "恢復中", ready: "可以練", fresh: "久未訓練" }
const DECOR = new Set(["head", "hair", "hands", "feet", "ankles", "knees"])

export function statusLine(m: Muscle) {
  return `${STATUS_LABEL[m.status]} · ${m.days_ago === null ? "還沒練過" : m.days_ago === 0 ? "今天練過" : `${m.days_ago} 天前練過`} · 本週負荷 ${m.load7}`
}

function Figure({ parts, outline, viewBox, label, muscles, hover, pinned, onHover, onPin, onMove }: {
  parts: Part[]
  outline: string
  viewBox: string
  label: string
  muscles: Record<string, Muscle>
  hover: string | null
  pinned: string | null
  onHover: (slug: string | null) => void
  onPin: (slug: string) => void
  onMove: (e: React.MouseEvent) => void
}) {
  const maxLoad = Math.max(1, ...Object.values(muscles).map((m) => m.load7))
  return (
    <figure className="flex min-w-0 flex-col items-center">
      <svg viewBox={viewBox} className="muscle-map h-[440px] w-auto max-w-full" role="img" aria-label={`${label}肌群圖`} onMouseMove={onMove}>
        <path d={outline} className="muscle-outline" />
        {parts.map((p) => {
          if (DECOR.has(p.slug)) return <g key={p.slug} className="muscle-decor">{p.d.map((d, i) => <path key={i} d={d} />)}</g>
          const info = MUSCLE_INFO[p.slug]
          if (!info) return null
          const m = info.group ? muscles[info.group] : undefined
          const heat = m ? m.load7 / maxLoad : 0
          return (
            <g
              key={p.slug}
              className={cn("muscle", m ? m.status : "info", (hover === p.slug || pinned === p.slug) && "on")}
              style={{ ["--heat" as string]: heat.toFixed(2) }}
              onMouseEnter={() => onHover(p.slug)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onPin(p.slug)}
            >
              {p.d.map((d, i) => <path key={i} d={d} />)}
            </g>
          )
        })}
      </svg>
      <figcaption className="sys-label mt-1">{label}</figcaption>
    </figure>
  )
}

/**
 * A gym-chart muscle map, front and back. Hovering a muscle shows its name next to the cursor;
 * the selected (hovered, or clicked to pin) muscle is reported through onSelect for the detail panel.
 */
export function BodyHologram({ muscles, onSelect }: {
  muscles: Muscle[]
  onSelect: (slug: string | null, pinned: boolean) => void
}) {
  const byId = Object.fromEntries(muscles.map((m) => [m.id, m]))
  const [hover, setHover] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const box = useRef<HTMLDivElement>(null)

  const onHover = (slug: string | null) => {
    setHover(slug)
    onSelect(slug ?? pinned, Boolean(!slug && pinned))
  }
  const onPin = (slug: string) => {
    const next = pinned === slug ? null : slug
    setPinned(next)
    onSelect(next ?? slug, Boolean(next))
  }
  const onMove = (e: React.MouseEvent) => {
    const r = box.current?.getBoundingClientRect()
    if (r) setPos({ x: e.clientX - r.left, y: e.clientY - r.top })
  }
  const info = hover ? MUSCLE_INFO[hover] : null
  const m = info?.group ? byId[info.group] : undefined

  return (
    <div ref={box} className="relative grid grid-cols-2 gap-2">
      <Figure parts={FRONT} outline={OUTLINE_FRONT} viewBox="0 0 724 1448" label="front" muscles={byId} hover={hover} pinned={pinned} onHover={onHover} onPin={onPin} onMove={onMove} />
      <Figure parts={BACK} outline={OUTLINE_BACK} viewBox="724 0 724 1448" label="back" muscles={byId} hover={hover} pinned={pinned} onHover={onHover} onPin={onPin} onMove={onMove} />
      {info && (
        <div className="muscle-chip pointer-events-none absolute z-10" style={{ left: pos.x + 14, top: pos.y + 10 }}>
          <span className="block text-[13px] font-semibold text-white">{info.name}</span>
          <span className="block text-[11px] text-[rgb(219_232_255/0.6)]">{m ? statusLine(m).split(" · ").slice(0, 2).join(" · ") : info.en}</span>
        </div>
      )}
    </div>
  )
}
