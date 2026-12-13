// 升級系統 in the browser: a port of levelup.py and game.py, fed by the quick log.
import type { LevelUp, SearchHit, TodayLogs, World } from "@/lib/api"
import * as R from "@/static/rules"
import { addDays, iso, load, newId, save, type Save, type SavedGate } from "@/static/store"
import { hours, linesOf, minutes, parseExercises } from "@/static/vit"

export const LOG_KINDS = ["運動", "學習", "專注", "睡眠", "飲食", "體重", "旅遊", "新聞", "創作", "互動", "語言"]
const STATS: [string, string, string][] = [
  ["STR", "力量", "「運動」紀錄"], ["AGI", "敏捷", "「專注」的分鐘數"], ["VIT", "體力", "「睡眠」「飲食」「體重」紀錄"],
  ["INT", "智力", "「學習」的分鐘數"], ["MEN", "精神", "「旅遊」紀錄"], ["PER", "感知", "「新聞」心得，一則一行，至少 12 個字"],
  ["MAG", "魔力", "「創作」的分鐘數"], ["CHA", "魅力", "「互動」與「語言」紀錄"],
]
const NAMES = STATS.map(([, n]) => n)

// ---------- one day's numbers ----------
type Metrics = Record<"exercise" | "study" | "focus" | "sleep" | "meals" | "weighed" | "news" | "creation" | "social" | "language" | "travel", number>

function dayMetrics(s: Save, day: string): Metrics {
  const l = (kind: string) => linesOf(s, day, kind)
  const mins = (kind: string) => l(kind).reduce((n, t) => n + minutes(t), 0)
  return {
    exercise: l("運動").flatMap(parseExercises).reduce((n, e) => n + e.minutes, 0),
    study: mins("學習"), focus: mins("專注"), creation: mins("創作"), language: mins("語言"),
    sleep: Math.round(Math.max(0, ...l("睡眠").map(hours)) * 10) / 10,
    meals: l("飲食").length, weighed: l("體重").length ? 1 : 0,
    news: l("新聞").filter((t) => t.replace(/\s/g, "").length >= 12).length,
    social: l("互動").length, travel: l("旅遊").length,
  }
}

/** Caps, bonuses and multipliers in effect on `day` (skills, job, potion). */
function mods(s: Save, day: string) {
  const out = { capStr: 90, capPer: 60, sleepBonus: 0, mult: {} as Record<string, number>, boost: 1 }
  for (const k of R.SKILLS) {
    if ((s.skills[k.id] ?? "9999") > day) continue
    if (k.effect === "mult") out.mult[k.stat] = (out.mult[k.stat] ?? 1) + k.value
    else if (k.effect === "cap_str") out.capStr = k.value
    else if (k.effect === "cap_per") out.capPer = k.value
    else if (k.effect === "sleep_bonus") out.sleepBonus += k.value
  }
  if (s.job && s.job.since <= day)
    for (const st of R.JOBS.find((j) => j.id === s.job!.id)?.stats ?? []) out.mult[st] = (out.mult[st] ?? 1) + R.JOB_BONUS
  if (s.used.some((u) => u.item === "xp_boost" && u.day === day)) out.boost = 1.5
  return out
}

function dayXp(m: Metrics, mod: ReturnType<typeof mods>): Record<string, number> {
  const base: Record<string, number> = {
    力量: Math.min(m.exercise, mod.capStr),
    敏捷: Math.min(Math.floor(m.focus / 2), 120),
    體力: (m.sleep >= 7 && m.sleep <= 9.5 ? 40 + mod.sleepBonus : m.sleep >= 6 && m.sleep < 7 ? 20 : 0) + Math.min(m.meals * 10, 30) + (m.weighed ? 5 : 0),
    智力: Math.min(m.study, 200),
    精神: Math.min(m.travel * 30, 90),
    感知: Math.min(m.news * 15, mod.capPer),
    魔力: Math.min(m.creation, 200),
    魅力: Math.min(m.social * 15 + m.language, 120),
  }
  // the tiny epsilon keeps e.g. 100 × 1.15 from landing on 114.999…
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Math.trunc(v * (mod.mult[k] ?? 1) * mod.boost + 1e-9)]))
}

// ---------- daily quests ----------
type Quest = { stat: string; title: string; goal: number; unit: string; progress: (m: Metrics) => number }
const QUESTS: Record<string, Quest> = {
  study: { stat: "智力", title: "學習或閱讀 30 分鐘", goal: 30, unit: "分", progress: (m) => m.study },
  exercise: { stat: "力量", title: "運動 30 分鐘", goal: 30, unit: "分", progress: (m) => m.exercise },
  focus: { stat: "敏捷", title: "專注 60 分鐘", goal: 60, unit: "分", progress: (m) => m.focus },
  news: { stat: "感知", title: "寫 2 則新聞心得", goal: 2, unit: "則", progress: (m) => m.news },
  create: { stat: "魔力", title: "創作 30 分鐘", goal: 30, unit: "分", progress: (m) => m.creation },
  people: { stat: "魅力", title: "和人互動 1 次，或練語言 20 分鐘", goal: 1, unit: "次", progress: (m) => m.social + Math.floor(m.language / 20) },
  sleep: { stat: "體力", title: "睡滿 7 小時", goal: 7, unit: "小時", progress: (m) => m.sleep },
}
/** The log kind that moves each quest forward. */
export const QUEST_KIND: Record<string, string> = { study: "學習", exercise: "運動", focus: "專注", news: "新聞", create: "創作", people: "互動", sleep: "睡眠" }
const ROTATING = ["focus", "news", "create", "people", "sleep"]

/** Study and exercise every day, plus one more picked from the date. */
function questsFor(day: string): string[] {
  let h = 2166136261
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
  return ["study", "exercise", ROTATING[((h ^ (h >>> 13)) >>> 0) % ROTATING.length]]
}

// ---------- gates ----------
const METRICS: Record<string, [string, string, (m: Metrics) => number]> = {
  focus: ["專注", "分", (m) => m.focus], exercise: ["運動", "分", (m) => m.exercise], study: ["學習", "分", (m) => m.study],
  creation: ["創作", "分", (m) => m.creation], news: ["新聞心得", "則", (m) => m.news], social: ["互動", "次", (m) => m.social],
  language: ["語言練習", "分", (m) => m.language], sleep: ["睡足 7 小時", "天", (m) => (m.sleep >= 7 ? 1 : 0)],
}
const metricOf = (key: string) => METRICS[key] ?? METRICS.focus
function gateProgress(s: Save, g: SavedGate): number {
  let n = 0
  for (let day = g.opened; day <= g.deadline; day = addDays(day, 1)) if (s.logs[day]) n += metricOf(g.metric)[2](dayMetrics(s, day))
  return n
}

// ---------- levels ----------
const xpFor = (level: number) => Math.trunc(60 * (level - 1) ** 1.6)
function levelOf(xp: number): number {
  let lv = 1
  while (xpFor(lv + 1) <= xp) lv++
  return lv
}

type Counts = { study: number; studyDays: number; exercise: number; focus: number; news: number; create: number; social: number; best: number; level: number; minPoints: number }
const TITLES: [string, string, string, (c: Counts) => boolean][] = [
  ["first_study", "求知者", "第一次記下學習", (c) => c.study > 0],
  ["study7", "記錄者", "累積 7 天有學習紀錄", (c) => c.studyDays >= 7],
  ["first_move", "起身", "第一次記下運動", (c) => c.exercise > 0],
  ["move3000", "鋼鐵之軀", "累積運動 3,000 分鐘", (c) => c.exercise >= 3000],
  ["focus1000", "時間掌控者", "累積專注 1,000 分鐘", (c) => c.focus >= 1000],
  ["news50", "千里眼", "累積 50 則新聞心得", (c) => c.news >= 50],
  ["create", "創造者", "累積創作 1,000 分鐘", (c) => c.create >= 1000],
  ["people30", "交際家", "累積 30 次互動", (c) => c.social >= 30],
  ["streak7", "七日之誓", "連續 7 天完成每日任務", (c) => c.best >= 7],
  ["streak30", "鋼鐵意志", "連續 30 天完成每日任務", (c) => c.best >= 30],
  ["all50", "全能", "八項屬性都達到 50", (c) => c.minPoints >= 50],
  ["rankC", "C 級", "等級達到 20", (c) => c.level >= 20],
  ["rankA", "A 級", "等級達到 50", (c) => c.level >= 50],
]

export function levelupView(): LevelUp {
  const s = load()
  const before = JSON.stringify(s)
  const today = iso()
  const statXp: Record<string, number> = Object.fromEntries(NAMES.map((n) => [n, 0]))
  const metrics: Record<string, Metrics> = {}
  const clears = new Set<string>()
  const missed: string[] = []
  let earned = 0
  for (let day = s.started; day <= today; day = addDays(day, 1)) {
    const m = (metrics[day] = dayMetrics(s, day))
    for (const [k, v] of Object.entries(dayXp(m, mods(s, day)))) statXp[k] += v
    const qs = questsFor(day)
    const done = qs.filter((q) => QUESTS[q].progress(m) >= QUESTS[q].goal).length
    earned += done * R.QUEST_GOLD
    if (done === qs.length) {
      clears.add(day)
      earned += R.CLEAR_GOLD
    } else if (day !== s.started && day !== today) missed.push(day) // the first day and today don't count as missed
  }

  // Shields cover missed days, oldest first.
  for (const day of missed) {
    if (s.shielded.includes(day)) continue
    if ((s.inventory.shield ?? 0) <= 0) break
    s.inventory.shield--
    s.shielded.push(day)
  }
  const penalties = missed.filter((d) => !s.shielded.includes(d))
  let streak = 0, best = 0
  for (let day = s.started; day <= today; day = addDays(day, 1)) {
    if (clears.has(day) || s.shielded.includes(day)) best = Math.max(best, ++streak)
    else if (day !== today) streak = 0
  }

  const gates = s.gates.map((g) => {
    const progress = gateProgress(s, g)
    if (g.status === "open" && progress >= g.target) Object.assign(g, { status: "cleared", cleared: today })
    else if (g.status === "open" && today > g.deadline) g.status = "failed"
    return { ...g, progress, label: metricOf(g.metric)[0], unit: metricOf(g.metric)[1] }
  })
  const won = gates.filter((g) => g.status === "cleared")
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  const xp = sum(Object.values(statXp)) + clears.size * R.DAILY_CLEAR_XP + streak * 10 + sum(won.map((g) => g.reward_xp))
  const level = levelOf(xp)
  const points = Object.fromEntries(NAMES.map((n) => [n, 10 + Math.floor(statXp[n] / 50) + (s.allocated[n] ?? 0)]))
  const learned = R.SKILLS.filter((k) => !s.skills[k.id] && points[k.stat] >= k.need)
  for (const k of learned) s.skills[k.id] = today

  earned += R.LEVEL_GOLD * (level - 1) + sum(won.map((g) => g.reward_gold))
  const spent = sum(s.purchases.map((p) => p.price))
  const penalty = R.PENALTY_GOLD * penalties.length
  const mt = metrics[today] ?? dayMetrics(s, today)
  const quests = questsFor(today).map((id) => {
    const { stat, title, goal, unit, progress } = QUESTS[id]
    return { id, stat, title, goal, unit, progress: progress(mt), done: progress(mt) >= goal }
  })
  const todayXp = dayXp(mt, mods(s, today))
  const all = Object.values(metrics)
  const counts: Counts = {
    study: sum(all.map((m) => m.study)), studyDays: all.filter((m) => m.study > 0).length, exercise: sum(all.map((m) => m.exercise)),
    focus: sum(all.map((m) => m.focus)), news: sum(all.map((m) => m.news)), create: sum(all.map((m) => m.creation)),
    social: sum(all.map((m) => m.social)), best, level, minPoints: Math.min(...Object.values(points)),
  }
  const log = [
    ...[...clears].map((d) => ({ title: `${d} 每日任務完成`, stat: "總等級", xp: R.DAILY_CLEAR_XP, at: `${d}T23:59:00` })),
    ...won.map((g) => ({ title: `擊破 ${g.monster}`, stat: "傳送門", xp: g.reward_xp, at: `${g.cleared}T23:58:00` })),
    ...penalties.map((d) => ({ title: `${d} 未完成每日任務：懲罰 −${R.PENALTY_GOLD} 金幣`, stat: "懲罰", xp: 0, at: `${d}T23:57:00` })),
  ].sort((a, b) => b.at.localeCompare(a.at))

  if (JSON.stringify(s) !== before) save(s)
  return {
    started: s.started, level, rank: R.RANKS.filter(([lv]) => level >= lv).at(-1)![1], xp, level_floor: xpFor(level), level_next: xpFor(level + 1),
    stats: STATS.map(([code, name, source]) => ({ code, name, source, xp: statXp[name], points: points[name], allocated: s.allocated[name] ?? 0, today: todayXp[name] })),
    quests, cleared_today: quests.every((q) => q.done), streak, best_streak: best,
    calendar: Array.from({ length: 28 }, (_, i) => addDays(today, i - 27)).map((day) => ({
      day, cleared: clears.has(day), shielded: s.shielded.includes(day), penalty: penalties.includes(day), chars: 0,
      minutes: metrics[day]?.exercise ?? 0, before_start: day < s.started,
    })),
    titles: TITLES.map(([id, name, description, test]) => ({ id, name, description, earned: test(counts) })),
    log: log.slice(0, 15), writing_today: 0, exercise_today: { minutes: mt.exercise, items: linesOf(s, today, "運動") }, daily_note: "",
    gold: Math.max(0, earned - spent - penalty), gold_detail: { earned, spent, penalty },
    spare_points: R.POINTS_PER_LEVEL * (level - 1) - sum(Object.values(s.allocated)),
    job: R.JOBS.find((j) => j.id === s.job?.id) ?? null, boost_today: mods(s, today).boost > 1, new_skills: learned.map((k) => k.name), gates,
  }
}

// ---------- the world: shop, skills, jobs, gates ----------
const discount = (s: Save) => R.SKILLS.filter((k) => k.effect === "discount" && s.skills[k.id]).reduce((n, k) => n + k.value, 0)
function shopItems(s: Save) {
  const off = discount(s)
  const owned = new Set(s.purchases.filter((p) => p.kind === "collectible").map((p) => p.item))
  return [...R.SYSTEM_ITEMS, ...s.rewards, ...R.COLLECTIBLES].map((i) => ({
    ...i, price: Math.round(i.price * (1 - off)), ...(i.kind === "collectible" ? { owned: owned.has(i.id) } : {}),
  }))
}

export function worldView(): World {
  const v = levelupView()
  const s = load()
  const points = Object.fromEntries(v.stats.map((x) => [x.name, x.points]))
  return {
    ...v, shop: shopItems(s), inventory: s.inventory, purchases: s.purchases.slice(-20).reverse(), rewards: s.rewards, discount: discount(s),
    skills: R.SKILLS.map((k) => ({ ...k, learned: s.skills[k.id] ?? null, current: points[k.stat] ?? 0 })),
    jobs: R.JOBS, job_rule: { level: R.JOB_LEVEL, streak: R.JOB_STREAK, bonus: R.JOB_BONUS },
    can_change_job: !s.job && v.level >= R.JOB_LEVEL && v.best_streak >= R.JOB_STREAK,
    gate_templates: R.GATE_TEMPLATES.map((t) => ({
      ...t, label: metricOf(t.metric)[0], unit: metricOf(t.metric)[1], reward_xp: R.GATE_REWARD[t.rank][0], reward_gold: R.GATE_REWARD[t.rank][1],
    })),
    metric_options: Object.entries(METRICS).map(([value, [label, unit]]) => ({ value, label, unit })),
    rules: { quest_gold: R.QUEST_GOLD, clear_gold: R.CLEAR_GOLD, level_gold: R.LEVEL_GOLD, penalty_gold: R.PENALTY_GOLD, points_per_level: R.POINTS_PER_LEVEL },
    places: [], place_categories: {},
  }
}

type Body = {
  id?: string; stat?: string; tid?: string; rewards?: { id?: string; name?: string; price?: number }[]
  custom?: { monster?: string; lore?: string; metric?: string; target?: number; days?: number; rank?: string }
}
export function worldAction(action: string, body: Body): World {
  const v = levelupView() // also settles gates, shields and skills first
  const s = load()
  const today = iso()
  const int = (n: unknown, lo: number, hi: number, def: number) => Math.max(lo, Math.min(hi, Math.trunc(Number(n)) || def))
  switch (action) {
    case "allocate":
      if (v.spare_points <= 0) throw new Error("沒有可分配的能力點")
      if (!NAMES.includes(body.stat ?? "")) throw new Error("沒有這個屬性")
      s.allocated[body.stat!] = (s.allocated[body.stat!] ?? 0) + 1
      break
    case "job":
      if (s.job) throw new Error("已經轉職過了（二轉在 Lv.30 開放）")
      if (v.level < R.JOB_LEVEL || v.best_streak < R.JOB_STREAK) throw new Error(`轉職條件：Lv.${R.JOB_LEVEL} 且連續完成每日任務 ${R.JOB_STREAK} 天`)
      if (!R.JOBS.some((j) => j.id === body.id)) throw new Error("沒有這個職業")
      s.job = { id: body.id!, since: today }
      break
    case "buy": {
      const item = shopItems(s).find((i) => i.id === body.id)
      if (!item) throw new Error("商店沒有這個商品")
      if ("owned" in item && item.owned) throw new Error("已經收藏了")
      if (v.gold < item.price) throw new Error("金幣不足")
      s.purchases.push({ id: newId(), item: item.id, name: item.name, price: item.price, at: `${today}T${new Date().toTimeString().slice(0, 8)}`, kind: item.kind })
      if (item.kind === "consumable") s.inventory[item.id] = (s.inventory[item.id] ?? 0) + 1
      break
    }
    case "use":
      if (body.id !== "xp_boost") throw new Error("這個道具會自動使用")
      if ((s.inventory.xp_boost ?? 0) <= 0) throw new Error("背包裡沒有這個道具")
      if (s.used.some((u) => u.item === "xp_boost" && u.day === today)) throw new Error("今天已經用過了")
      s.inventory.xp_boost--
      s.used.push({ item: "xp_boost", day: today })
      break
    case "rewards":
      s.rewards = (body.rewards ?? []).slice(0, 30).flatMap((r) => {
        const name = String(r.name ?? "").trim().slice(0, 30)
        return name ? [{ id: r.id || `r-${newId()}`, name, price: int(r.price, 10, 100_000, 100), kind: "reward" as const, desc: "自訂獎勵" }] : []
      })
      break
    case "gate": {
      let g: R.GateTemplate
      if (body.tid) {
        const t = R.GATE_TEMPLATES.find((x) => x.tid === body.tid)
        if (!t) throw new Error("沒有這個傳送門")
        if (s.gates.some((x) => x.tid === t.tid && x.status === "open")) throw new Error("這個傳送門已經開著了")
        g = t
      } else {
        const c = body.custom ?? {}
        if (!c.metric || !(c.metric in METRICS)) throw new Error("請選擇攻擊方式")
        g = { tid: "custom", monster: (c.monster || "未知的魔物").slice(0, 20), lore: (c.lore ?? "").slice(0, 80), metric: c.metric,
          rank: c.rank && c.rank in R.GATE_REWARD ? c.rank : "D", target: int(c.target, 1, 1_000_000, 1), days: int(c.days, 1, 60, 7) }
      }
      const [reward_xp, reward_gold] = R.GATE_REWARD[g.rank]
      s.gates.push({ ...g, id: newId(), opened: today, deadline: addDays(today, g.days - 1), status: "open", reward_xp, reward_gold })
      break
    }
    case "abandon":
      for (const g of s.gates) if (g.id === body.id && g.status === "open") g.status = "abandoned"
      break
    default:
      throw new Error("網頁版沒有這個功能")
  }
  save(s)
  return worldView()
}

// ---------- quick log ----------
export const todayLogs = (): TodayLogs => ({ path: "", kinds: LOG_KINDS, lines: load().logs[iso()] ?? [] })
export function addLog(kind: string, text: string): TodayLogs {
  if (!LOG_KINDS.includes(kind)) throw new Error("未知的紀錄類別")
  const clean = text.split(/\s+/).filter(Boolean).join(" ").slice(0, 300)
  if (!clean) throw new Error("請輸入內容")
  const s = load()
  ;(s.logs[iso()] ??= []).push({ kind, text: clean })
  save(s)
  return todayLogs()
}
/** Take back one of today's lines (a typo, or logged twice). */
export function removeLog(index: number): TodayLogs {
  const s = load()
  s.logs[iso()]?.splice(index, 1)
  save(s)
  return todayLogs()
}

// ---------- search ----------
export function search(q: string): SearchHit[] {
  const low = q.trim().toLowerCase()
  if (!low) return []
  const s = load()
  const hit = (group: string, title: string, sub: string, target: string): SearchHit => ({ group, title, sub, action: "route", target })
  return [
    ...[...R.SYSTEM_ITEMS, ...s.rewards].map((i) => hit("商店", i.name, i.desc, "#/shop")),
    ...R.COLLECTIBLES.map((i) => hit("收藏", i.name, i.desc, "#/showroom")),
    ...R.SKILLS.map((k) => hit("技能", k.name, k.desc, "#/skills")),
    ...R.JOBS.map((j) => hit("職業", j.name, j.desc, "#/skills")),
    ...[...R.GATE_TEMPLATES, ...s.gates.filter((g) => g.tid === "custom")].map((g) => hit("傳送門", g.monster, g.lore, "#/gates")),
    ...Object.entries(s.logs).sort(([a], [b]) => b.localeCompare(a))
      .flatMap(([day, lines]) => lines.map((l) => hit("紀錄", l.text, `${day} ${l.kind}`, ["運動", "飲食", "睡眠", "體重"].includes(l.kind) ? "#/vit" : "#/today"))),
  ].filter((h) => h.title.toLowerCase().includes(low) || h.sub.toLowerCase().includes(low)).slice(0, 40)
}
