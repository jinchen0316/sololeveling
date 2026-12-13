// The web version's storage: one JSON document in this browser's localStorage.
import type { Nutrients, VitProfile } from "@/lib/api"
import { DEFAULT_REWARDS } from "@/static/rules"

const KEY = "sololeveling-save-v1" // prefixed: every site under the same github.io address shares one localStorage

export type SavedGate = {
  id: string; tid: string; monster: string; lore: string; rank: string; metric: string; target: number; days: number
  opened: string; deadline: string; status: "open" | "cleared" | "failed" | "abandoned"; cleared?: string
  reward_xp: number; reward_gold: number
}
export type Save = {
  version: 1
  started: string
  logs: Record<string, { kind: string; text: string }[]>
  food: Record<string, Nutrients> // the user's own numbers, remembered per food line
  profile: Omit<VitProfile, "saved"> | null
  allocated: Record<string, number>
  job: { id: string; since: string } | null
  skills: Record<string, string> // id → day learned
  purchases: { id: string; item: string; name: string; price: number; at: string; kind: string }[]
  inventory: Record<string, number>
  used: { item: string; day: string }[]
  shielded: string[]
  rewards: { id: string; name: string; price: number; kind: "reward"; desc: string }[]
  gates: SavedGate[]
}

/** Local calendar day, YYYY-MM-DD. */
export function iso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number)
  return iso(new Date(y, m - 1, d + n))
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
export const newId = () => Math.random().toString(16).slice(2, 10).padEnd(8, "0")

const fresh = (): Save => ({
  version: 1, started: iso(), logs: {}, food: {}, profile: null, allocated: {}, job: null, skills: {}, purchases: [],
  inventory: {}, used: [], shielded: [], rewards: structuredClone(DEFAULT_REWARDS) as Save["rewards"], gates: [],
})

export function load(): Save {
  const raw = localStorage.getItem(KEY)
  if (!raw) {
    const s = fresh() // the system awakens now
    save(s)
    return s
  }
  try {
    return check(JSON.parse(raw))
  } catch {
    // Never overwrite records we can't read: set them aside, then start again.
    localStorage.setItem(`${KEY}-broken-${Date.now()}`, raw)
    const s = fresh()
    save(s)
    return s
  }
}

export function save(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    throw new Error("瀏覽器不允許儲存，紀錄沒有存到（可能是無痕模式或空間已滿）")
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Make sure a document (a backup file, or what's in storage) has the shape the game needs. */
function check(v: unknown): Save {
  if (!isObj(v) || v.version !== 1 || typeof v.started !== "string" || !DAY.test(v.started) || Number.isNaN(Date.parse(v.started)) || !isObj(v.logs))
    throw new Error("這不是升級系統的備份檔")
  const base = fresh()
  const out: Record<string, unknown> = { ...base }
  for (const [k, def] of Object.entries(base)) {
    const got = v[k]
    if (got === undefined) continue
    const ok = k === "job" || k === "profile" ? got === null || isObj(got) : Array.isArray(def) ? Array.isArray(got) : isObj(def) ? isObj(got) : typeof got === typeof def
    if (!ok) throw new Error(`備份檔的「${k}」格式不對`)
    out[k] = got
  }
  const s = out as Save
  for (const [day, lines] of Object.entries(s.logs))
    if (!DAY.test(day) || !Array.isArray(lines) || lines.some((l) => !isObj(l) || typeof l.kind !== "string" || typeof l.text !== "string"))
      throw new Error("備份檔的紀錄格式不對")
  return s
}

export const exportText = () => JSON.stringify(load(), null, 1)
export function importText(text: string): Save {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    throw new Error("檔案讀不出來，請選擇從這裡下載的備份檔")
  }
  const s = check(v)
  save(s)
  return s
}
export const clearAll = () => save(fresh())
