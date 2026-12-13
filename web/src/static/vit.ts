// 體質 in the browser: a port of vit.py. Training, recovery, targets and trends come from the user's log lines;
// food numbers are typed in by the user (the desktop version asks an AI to estimate them).
import type { Muscle, Nutrients, Vit, VitExercise, VitProfile } from "@/lib/api"
import { ACTIVITY, CARDIO, EXERCISES, GOALS, GROUPS } from "@/static/rules"
import { addDays, daysBetween, iso, load, save, type Save } from "@/static/store"

const KEYS = Object.keys(EXERCISES).sort((a, b) => b.length - a.length) // longer names win

/** 「跑步 30 分」「重訓 1 小時」「游泳 1.5h」「騎車 1h20m」→ minutes */
export function minutes(text: string): number {
  let total = 0
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(小時|hr|h|分鐘|分|min|m)(?![a-z])/gi))
    total += Number(m[1]) * (["小時", "hr", "h"].includes(m[2].toLowerCase()) ? 60 : 1)
  return Math.trunc(total)
}
const num = (text: string) => {
  const m = text.match(/\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : null
}
export const hours = (text: string) => (minutes(text) ? minutes(text) / 60 : (num(text) ?? 0))
export const linesOf = (s: Save, day: string, kind: string) => (s.logs[day] ?? []).filter((l) => l.kind === kind).map((l) => l.text)

/** 「深蹲 5x5 80kg、臥推 3x8、跑步 30 分」→ one entry per exercise with its muscles and load. */
export function parseExercises(line: string): VitExercise[] {
  return line.split(/[、，,;；/]+/).map((p) => p.trim()).filter(Boolean).map((part) => {
    const low = part.toLowerCase()
    const match = KEYS.find((k) => low.includes(k)) ?? null
    const mins = minutes(part)
    const reps = part.match(/(\d+)\s*[x×*]\s*\d+/)
    const cardio = CARDIO.some((c) => low.includes(c)) && !reps
    const sets = cardio ? 0 : Number(reps?.[1] ?? part.match(/(\d+)\s*組/)?.[1] ?? 3)
    const load = cardio ? mins / 10 : sets // ~10 min of cardio ≈ one hard set for the legs it uses
    const muscles = Object.fromEntries(Object.entries(match ? EXERCISES[match] : {}).map(([g, w]) => [g, Math.round(w * load * 100) / 100]))
    return { text: part, match, cardio, minutes: mins || sets * 3, sets, muscles }
  })
}

const DEFAULT_PROFILE: Omit<VitProfile, "saved"> = { sex: "male", age: 30, height: 175, weight: 70, activity: 1.55, goal: "maintain" }
const clamp = (v: unknown, lo: number, hi: number, def: number) => Math.max(lo, Math.min(hi, Number(v) || def))

export function saveProfile(p: Partial<VitProfile>): VitProfile {
  const s = load()
  const want = Number(p.activity) || 1.55
  s.profile = {
    sex: p.sex === "female" ? "female" : "male",
    age: Math.trunc(clamp(p.age, 12, 100, 30)), height: clamp(p.height, 120, 230, 175), weight: clamp(p.weight, 30, 250, 70),
    activity: ACTIVITY.map(([a]) => a).reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)),
    goal: p.goal && p.goal in GOALS ? p.goal : "maintain",
  }
  save(s)
  return { ...s.profile, saved: true }
}

const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fiber", "sodium"] as const

/** Remember the numbers for a food line; the same line fills itself in next time. */
export function setFood(line: string, n: Partial<Nutrients>): Vit {
  const s = load()
  s.food[line] = Object.fromEntries(NUTRIENTS.map((k) => [k, clamp(n[k], 0, 100_000, 0)])) as Nutrients
  save(s)
  return vitView()
}

export function vitView(): Vit {
  const s = load()
  const today = iso()
  const since = addDays(today, -60), weekAgo = addDays(today, -6)
  const days = Object.keys(s.logs).filter((d) => d >= since && d <= today).sort()
  const prof = { ...DEFAULT_PROFILE, ...s.profile }

  const load7: Record<string, number> = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, 0]))
  const last: Record<string, string> = {}
  const sessions: Vit["sessions"] = []
  for (const day of days) {
    const items = linesOf(s, day, "運動").flatMap(parseExercises)
    if (!items.length) continue
    sessions.push({ day, items, minutes: items.reduce((n, e) => n + e.minutes, 0) })
    for (const e of items)
      for (const [g, v] of Object.entries(e.muscles)) {
        if (v >= 0.5) last[g] = day // light involvement doesn't count as trained
        if (day >= weekAgo) load7[g] += v
      }
  }
  const muscles: Muscle[] = Object.entries(GROUPS).map(([id, [name, side]]) => {
    const ago = last[id] ? daysBetween(last[id], today) : null
    return { id, name, side, load7: Math.round(load7[id] * 10) / 10, days_ago: ago, status: ago === null || ago > 7 ? "fresh" : ago < 2 ? "recovering" : "ready" }
  })
  const byId = Object.fromEntries(muscles.map((m) => [m.id, m]))

  const split: [string, string[]][] = [["推", ["chest", "shoulders", "triceps"]], ["拉", ["lats", "traps", "biceps", "forearms"]],
    ["腿", ["quads", "hamstrings", "glutes", "calves"]], ["核心", ["core", "lower_back"]]]
  const when = (i: string) => `${byId[i].name}${byId[i].days_ago === null ? "還沒練過" : ` ${byId[i].days_ago} 天前練過`}`
  const suggestion = split
    .filter(([, ids]) => !ids.slice(0, 2).some((i) => byId[i].status === "recovering"))
    .map(([session, ids]) => ({ session, ids, need: ids.reduce((n, i) => n + 1 / (1 + byId[i].load7), 0) / ids.length }))
    .sort((a, b) => b.need - a.need).slice(0, 2)
    .map(({ session, ids }) => ({ session, muscles: ids.map((i) => byId[i].name), why: ids.slice(0, 2).map(when).join("、") }))

  const lastOf = (day: string, kind: string) => linesOf(s, day, kind).at(-1)
  const weights = days.flatMap((day) => {
    const kg = num(lastOf(day, "體重") ?? "")
    return kg ? [{ day, kg }] : []
  })
  const sleep = days.flatMap((day) => {
    const t = lastOf(day, "睡眠")
    return t === undefined ? [] : [{ day, hours: Math.round(hours(t) * 10) / 10 || null }]
  })
  const weight = weights.at(-1)?.kg ?? prof.weight

  const exMin = sessions.find((x) => x.day === today)?.minutes ?? 0
  const bmr = 10 * weight + 6.25 * prof.height - 5 * prof.age + (prof.sex === "male" ? 5 : -161)
  const [goal, factor, perKg] = GOALS[prof.goal]
  const tdee = bmr * prof.activity, kcal = tdee * factor, protein = perKg * weight, fat = (kcal * 0.25) / 9
  const food = linesOf(s, today, "飲食").map((line) => ({ line, ...(s.food[line] ?? {}), estimated: line in s.food }))
  const intake = Object.fromEntries(NUTRIENTS.map((k) => [k, Math.round(food.reduce((n, f) => n + ((f as Partial<Nutrients>)[k] ?? 0), 0))])) as Nutrients

  return {
    today, daily_note: "", muscles, suggestion, sessions: sessions.slice(-14).reverse(),
    week: Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((day) => ({ day, minutes: sessions.find((x) => x.day === day)?.minutes ?? 0 })),
    profile: { ...prof, saved: s.profile !== null },
    activity_levels: ACTIVITY.map(([value, label]) => ({ value, label })),
    goals: Object.entries(GOALS).map(([value, [label]]) => ({ value, label })),
    targets: {
      bmr: Math.round(bmr), tdee: Math.round(tdee), goal, kcal: Math.round(kcal), protein: Math.round(protein),
      carbs: Math.round(Math.max(0, (kcal - protein * 4 - fat * 9) / 4)), fat: Math.round(fat),
      fiber: Math.round((kcal / 1000) * 14), water: Math.round(weight * 35 + exMin * 10), sodium_max: 2300,
    },
    food, intake, pending_food: food.filter((f) => !f.estimated).length,
    weights: weights.slice(-30), sleep: sleep.slice(-14), weight_now: weight,
  }
}
