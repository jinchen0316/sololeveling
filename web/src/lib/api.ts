// Typed client for the FastAPI backend (dashboard.py).

export type QuickAction = {
  icon: string
  label: string
  description?: string
  prompt: string
  readonly?: boolean
  needsInput?: boolean
  google?: boolean
}

export type FileChange = { status: string; path: string }

export type ChangeSet = {
  base: string
  head: string
  commits: number
  files: FileChange[]
}

export type AgentId = "claude" | "gemini"

export type AgentInfo = {
  label: string
  models: string[]
  default_model: string
  installed: boolean
  ready: boolean
  hint: string | null
}

export type RouteSuggestion = { agent: AgentId; reason: string; confident: boolean; google?: boolean }

export type BriefingEvent = {
  start?: string
  end?: string
  title: string
  location?: string
  link?: string
  attendees?: number
  prep?: string
  event_id?: string
}
export type BriefingEmail = {
  from: string
  subject: string
  summary: string
  action?: string
  important?: boolean
  thread_id?: string
}
export type Briefing = {
  date?: string
  generated?: string
  summary?: string
  events?: BriefingEvent[]
  emails?: BriefingEmail[]
  todos?: { text: string; source?: string }[]
  focus?: string[]
  notes?: string[]
  newsletters?: { from: string; subject: string; summary: string; thread_id?: string }[]
}

export type GoogleStatus = {
  status: Record<string, string>
  unauthorized: string[]
  servers: string[]
  checked?: string
  tools: { read: number; write: number; blocked: number }
}

export type Schedule = { enabled: boolean; time: string | null }

export type NewsletterSource = {
  email: string
  name: string
  category: string
  description: string
  count: number
  last_date: string
  subjects: string[]
  language: string
  status: "keep" | "skip" | "unset"
  quiet?: boolean
}
export type Issue = { from: string; subject: string; summary: string; date?: string; thread_id?: string; url?: string; note?: string | null }
export type Newsletters = {
  sources: NewsletterSource[]
  scanned: string | null
  days: number | null
  categories: string[]
  digest_prompt: string | null
  issues: Issue[]
  fetched: string | null
  doc_sources: string[]
}

export type RoadmapItem = { line: number; raw: string; done: boolean; title: string; description: string }
export type RoadmapData = { note: string; groups: { title: string; items: RoadmapItem[] }[]; total: number; done: number; suggest_prompt: string }

export type Muscle = { id: string; name: string; side: "front" | "back" | "both"; load7: number; days_ago: number | null; status: "fresh" | "recovering" | "ready" }
export type VitExercise = { text: string; match: string | null; cardio: boolean; minutes: number; sets: number; muscles: Record<string, number> }
export type VitProfile = { sex: "male" | "female"; age: number; height: number; weight: number; activity: number; goal: "cut" | "maintain" | "bulk"; saved: boolean }
export type Nutrients = { kcal: number; protein: number; carbs: number; fat: number; fiber: number; sodium: number }
export type Vit = {
  today: string
  daily_note: string
  muscles: Muscle[]
  suggestion: { session: string; muscles: string[]; why: string }[]
  sessions: { day: string; items: VitExercise[]; minutes: number }[]
  week: { day: string; minutes: number }[]
  profile: VitProfile
  activity_levels: { value: number; label: string }[]
  goals: { value: string; label: string }[]
  targets: { bmr: number; tdee: number; goal: string; kcal: number; protein: number; carbs: number; fat: number; fiber: number; water: number; sodium_max: number }
  food: ({ line: string; estimated: boolean; note?: string } & Partial<Nutrients>)[]
  intake: Nutrients
  pending_food: number
  weights: { day: string; kg: number }[]
  sleep: { day: string; hours: number | null }[]
  weight_now: number
}

export type ShadowMember = {
  id: AgentId
  name: string
  cls: string
  role: string
  skills: string[]
  engine: string
  level: number
  rank: string
  xp: number
  level_floor: number
  level_next: number
  missions: number
  failed: number
  success: number | null
  work: { label: string; count: number; xp: number }[]
  last: { prompt: string; at: string | null; status: string } | null
}
export type ShadowMission = {
  id: string
  rank: string
  title: string
  desc: string
  reward: number
  shadow: AgentId
  prompt: string
  readonly: boolean
  google: boolean
  route?: string
}
export type SquadMember = {
  id: string; name: string; cls: string; role: string; skills: string[]
  level: number; rank: string; xp: number; level_floor: number; level_next: number
  missions: number; lessons: number; note: string; recent_lessons: string[]
}
export type Shadow = {
  shadows: ShadowMember[]
  members: SquadMember[]
  reports: { title: string; path: string; members: string[]; status: string; date: string }[]
  command_prompt: string
  missions: ShadowMission[]
  log: { agent: AgentId; prompt: string; status: string; at: string | null; thread: string | null }[]
  total_xp: number
}

export type Gate = {
  id: string; tid: string; monster: string; lore: string; rank: string; metric: string; target: number; days: number
  opened: string; deadline: string; status: "open" | "cleared" | "failed" | "abandoned"; cleared?: string
  reward_xp: number; reward_gold: number; progress: number; label: string; unit: string
}
export type ShopItem = {
  id: string; name: string; price: number; kind: "consumable" | "reward" | "collectible"; desc: string
  cat?: "car" | "drink"; model?: string; rarity?: string; owned?: boolean
}
export type Skill = { id: string; name: string; stat: string; need: number; effect: string; value: number; desc: string; learned: string | null; current: number }
export type Job = { id: string; name: string; stats: string[]; desc: string }
export type World = LevelUp & {
  shop: ShopItem[]
  inventory: Record<string, number>
  purchases: { id: string; item: string; name: string; price: number; at: string; kind: string }[]
  rewards: ShopItem[]
  discount: number
  skills: Skill[]
  jobs: Job[]
  job_rule: { level: number; streak: number; bonus: number }
  can_change_job: boolean
  gate_templates: (Omit<Gate, "id" | "opened" | "deadline" | "status" | "progress">)[]
  metric_options: { value: string; label: string; unit: string }[]
  rules: { quest_gold: number; clear_gold: number; level_gold: number; penalty_gold: number; points_per_level: number }
  places: Place[]
  place_categories: Record<string, { stat: string; xp: number; gold: number }>
}
export type Place = {
  id: string; text: string; label: string; query: string; address: string; lat: number; lon: number
  action: string; category: string; date: string | null; status: "planned" | "done"; created: string; done?: string; logged?: boolean
}
export type Writing = {
  diary: { path: string; text: string; date: string }
  articles: { path: string; title: string; folder: string; mtime: number }[]
  folders: string[]
}
export type LangCard = { id: string; word: string; reading: string; meaning: string; example: string; example_zh: string; box: number; due: string }
export type LangInfo = {
  code: "en" | "ja" | "fr"; name: string; speech: string; levels: string[]; level: string
  syllabus: Record<string, string[]>
  lessons: { id: string; level: string; topic: string; title: string; created: string; best: number | null }[]
  quizzes: number; avg: number | null; words: number; mastered: number; due: LangCard[]
}
export type TodayLogs = { path: string; kinds: string[]; lines: { kind: string; text: string }[] }
export type RemoteStatus = { lan: boolean; tailnet?: boolean; urls: string[] }
export type SearchHit = { group: string; title: string; sub: string; action: "note" | "route"; target: string }
export type Digest = {
  date: string; generated: string; focus: string[]; quests_left: string[]
  player: { level: number; rank: string; gold: number; streak: number }
  calendar: { events: { start?: string; end?: string; title?: string }[]; todos: { text: string }[] } | null
  training: { session: string; muscles: string[]; why: string; recovering: string[] } | null
  reading: { reading: string[]; next: { title: string; why: string }[] } | null
  learning: { maps: { map: string; view: string; topic: string; known: number; total: number }[] } | null
  words: { due: { lang: string; due: number }[] } | null
  card: { kind: "card" | "wiki"; title: string; path: string } | null
  companies: { id: string; label: string; items: { kind: string; text: string; date: string }[] }[]
  paper: { total: number; change: number; return: number; positions: number } | null
  news: { title: string; link: string; source: string }[]
  rules: { what: string; reward: string }[]
}

export type HobbyDomain = "car" | "drink"
export type HobbyView = { groups: { name: string; items: { title: string; label: string }[] }[]; saved: string[]; compare: string[] }
export type HobbyThumb = { title: string; thumb: string; description: string }
export type HobbyEntry = {
  title: string; zh_title: string; description: string; summary_en: string; summary_zh: string; image: string; thumb: string
  url: string; zh_url: string; infobox: { key: string; label: string; value: string }[]
}
export type HobbyCompare = { cars: { title: string; zh_title: string; thumb: string; url: string }[]; rows: { label: string; values: string[] }[] }
export type CarNews = {
  title: string; link: string; date: string; source: string; feed: string; lang: "zh" | "en"; desc: string
  summary: { text: string; note: string; at: string } | null
}

export type CompanyHit = { id: string; label: string; sub: string }
export type CompanyLink = { label: string; url: string }
export type CompanySummary = { text: string; note: string; at: string; url: string; doc: string }
export type TwRevenue = { month: string; rev: number | null; last_year: number | null; mom: number | null; yoy: number | null; ytd: number | null; ytd_yoy: number | null; note: string }
export type TwMargin = { q: string; revenue: number; gross: number | null; operating: number | null; net: number | null; eps: number | null; net_income: number | null }
export type TwNews = { date: string; time: string; title: string; clause: string; fact_date: string; body: string }
export type SecFiling = { form: string; date: string; report_date: string; acc: string; desc: string; items: string; url: string; index: string }
export type CompanyBase = {
  id: string; name: string; full_name: string; symbol: string; profile: Record<string, string>; links: CompanyLink[]
  watched: boolean; summaries: Record<string, CompanySummary>; sec_ready: boolean
}
export type TwCompany = CompanyBase & {
  market: "tw"; board: string; code: string; revenue: TwRevenue[]; margins: TwMargin[]; balance: Record<string, string>[]
  dividends: Record<string, string>[]; major_holders: string[]; news: TwNews[]; docs: CompanyLink[]; history_note: string
}
export type UsCompany = CompanyBase & {
  market: "us"; cik: string; filings: SecFiling[]; form_groups: Record<string, string[]>; form_notes: Record<string, string>
  financials: Record<string, number | string | null>[]; currency: string
}
export type Company = TwCompany | UsCompany
export type CompanyHome = { watch: { id: string; label: string }[]; sec_ready: boolean; sec_contact: string }

export type QuantStrategy = { id: string; name: string; desc: string; params: { key: string; label: string; default: number; min: number; max: number }[] }
export type QuantSymbol = { symbol: string; name: string }
export type QuantRunRow = { id: string; at: string; symbol: string; name: string; strategy: string; strategy_name: string; params: Record<string, number>; start: string; end: string; total: number; bench: number }
export type QuantData = { strategies: QuantStrategy[]; popular: QuantSymbol[]; runs: QuantRunRow[]; start_cash: number }
export type QuantMetrics = {
  total: number; cagr: number; mdd: number; sharpe: number; vol: number; trades: number
  win_rate: number | null; avg_trade: number | null; exposure: number; final: number
}
export type QuantBar = { t: string; o: number; h: number; l: number; c: number; v: number }
export type QuantTrade = { in: string; in_px: number; out: string | null; out_px: number; ret: number; days: number }
export type QuantRun = {
  id: string; at: string; symbol: string; name: string; currency: string; market: "tw" | "us" | "crypto"
  strategy: string; strategy_name: string; params: Record<string, number>; cash: number
  fees: { buy: number; sell: number; tax: number; slippage: number }; start: string; end: string
  metrics: QuantMetrics; benchmark: QuantMetrics; bars: QuantBar[]; lines: Record<string, (number | null)[]>
  equity: number[]; bench_equity: number[]; trades: QuantTrade[]; markers: { t: string; side: "buy" | "sell"; px: number }[]
}
export type QuantPosition = {
  symbol: string; name: string; qty: number; avg: number; price: number; currency: string; prev: number | null
  value: number; cost: number; pnl: number; pnl_pct: number
}
export type QuantOrder = {
  id: string; at: string; symbol: string; name: string; side: "buy" | "sell"; qty: number; price: number; currency: string; fx: number; fee: number; realized: number
}
export type QuantAccount = {
  cash: number; value: number; total: number; start_cash: number; return: number; realized: number; unrealized: number
  positions: QuantPosition[]; orders: QuantOrder[]; history: { day: string; equity: number }[]; created: string
}
export type QuantQuote = { symbol: string; name: string; price: number; prev: number | null; currency: string; time: string }

export type BookStatus = "unread" | "reading" | "done" | "wish"
export type Book = {
  id: string; title: string; author: string; status: BookStatus; rating: number; note: string; tags: string[]
  added: string; finished: string; cover?: string; year?: string; isbn?: string; pages?: number; categories?: string[]; description?: string
}
export type BookRec = {
  id: string; title: string; original_title: string; author: string; year: string; group: "延伸" | "補強" | "跨界"
  why: string; because: string[]; level: string; cover: string
}
export type BooksData = {
  books: Book[]; counts: Record<BookStatus, number>; statuses: Record<BookStatus, string>
  recs: { at: string; profile: string; from_shelf: { id: string; why: string }[]; items: BookRec[] } | null
}

export type ChessResult = "win" | "draw" | "loss"
export type ChessOpponent = {
  rank: string; name: string; lore: string; elo: number; random: number; skill: number; depth: number; movetime: number; xp: number; gold: number
  record: Record<ChessResult, number>
}
export type ChessGameRow = {
  id: string; day: string; at: string; rank: string; color: "w" | "b"; result: ChessResult; reason: string
  plies: number; xp: number; gold: number; opponent: string
  review: ChessReviewSummary | null
}
export type ChessReviewSummary = { accuracy: number; blunders: number; mistakes: number; inaccuracies: number }
export type ChessGameFull = { id: string; day: string; rank: string; color: "w" | "b"; result: ChessResult; reason: string; moves: string[] }
export type ChessData = {
  opponents: ChessOpponent[]; history: ChessGameRow[]; today_games: number; daily_rewarded: number; totals: Record<ChessResult, number>
}
export type ChessRecord = { game: ChessGameRow; xp: number; gold: number; view: ChessData }

export type LangData = { langs: LangInfo[]; today_xp: number }
export type QuizItem = { type: "choice" | "fill"; q: string; options: string[]; answer: string; explain: string }
export type Lesson = {
  id: string; lang: string; level: string; topic: string; title: string; intro: string; note: string
  sections: { heading: string; body: string }[]
  vocab: { word: string; reading: string; meaning: string; example: string; example_zh: string }[]
  quiz: QuizItem[]
}
export type ReadItem = { path: string; title: string; folder: string; mtime: number; mine: boolean }
export type ReadNote = { path: string; title: string; body: string; source?: string | null; mine: boolean }
export type Card = {
  path: string; stem: string; id: string; title: string; links: string[]; card_links: string[]; backlinks: string[]
  source: string; words: number; mtime: number; body?: string
}
export type CardBox = { cards: Card[]; orphans: string[]; hubs: string[]; folder: string }
export type LinkHint = { stem: string; path: string; kind: string; score: number; snippet: string; relation?: string; why?: string }
export type Article = { path: string; title: string; folder: string; body: string; tags: string[] }

export type LevelUp = {
  started: string
  level: number
  rank: string
  xp: number
  level_floor: number
  level_next: number
  stats: { code: string; name: string; source: string; xp: number; points: number; allocated: number; today: number }[]
  quests: { id: string; stat: string; title: string; goal: number; unit: string; progress: number; done: boolean }[]
  cleared_today: boolean
  streak: number
  best_streak: number
  calendar: { day: string; cleared: boolean; shielded: boolean; penalty: boolean; chars: number; minutes: number; before_start: boolean }[]
  titles: { id: string; name: string; description: string; earned: boolean }[]
  log: { title: string; stat: string; xp: number; at: string }[]
  writing_today: number
  exercise_today: { minutes: number; items: string[] }
  daily_note: string
  gold: number
  gold_detail: { earned: number; spent: number; penalty: number }
  spare_points: number
  job: Job | null
  boost_today: boolean
  new_skills: string[]
  gates: Gate[]
}

export type Prereq = { name: string; english: string; why: string; known?: boolean; explained?: boolean }
export type HardItem = {
  id: string
  url: string
  title: string
  title_zh: string
  source: string
  date: string
  one_line: string
  points: string[]
  subject: string
  field: string
  level: string
  type: string
  prerequisites: Prereq[]
  status: "keep" | "skip" | "unset"
  note: string | null
  added: string
  mine?: boolean
}
export type Hardknow = { items: HardItem[]; checked: string | null; subjects: string[]; levels: string[]; feeds: string[] }
export type Concept = {
  name: string
  english: string
  one_line: string
  subject: string
  prerequisites: Prereq[]
  note: string
  known: boolean
  markdown: string
}

export type WikiIngest = {
  path: string
  at: string
  summary: string
  created: string[]
  updated: string[]
  conflicts: string[]
  questions: string[]
}
export type WikiIssue = { kind: string; title: string; detail: string; pages: string[]; fix: string }
export type Wiki = {
  index: string
  log: string
  total: number
  counts: Record<string, number>
  recent: { date: string; action: string; title: string; lines: string[] }[]
  candidates: { path: string; title: string; kind: string; mtime: number; ingested: Omit<WikiIngest, "path"> | null }[]
  learn: { name: string; score: number; explained: boolean; why: string }[]
  lint: { orphans: string[]; not_indexed: string[]; missing: { name: string; count: number }[] }
  lint_ai: { at: string; issues: WikiIssue[] } | null
  query_prompt: string
}

export type Framework ={ id: string; label: string; hint: string; sections: string[] }
export type ResearchItem = { id: string; point: string; detail: string; source_title: string; source_url: string }
export type Research = {
  id: string
  topic: string
  focus: string
  framework: { id: string; label: string; sections: { title: string; guide: string }[] }
  status: "new" | "researching" | "ready" | "error" | "saved"
  created: string
  updated?: string
  summary: string
  sections: { title: string; items: ResearchItem[] }[]
  related_notes: string[]
  draft: string
  used: string[]
  note: string | null
  agent: AgentId | null
  error: string | null
}
export type ResearchSummary = { id: string; topic: string; framework: string; status: Research["status"]; updated: string; note: string | null; items: number }

export type NlmKind = "audio" | "study-guide" | "briefing" | "mind-map" | "slides" | "flashcards"
export type NlmJob = {
  id: string
  title: string
  kind: NlmKind
  notes: string[]
  instructions?: string
  status: "queued" | "creating" | "uploading" | "processing" | "generating" | "downloading" | "done" | "error"
  created: string
  updated?: string
  log?: { at: string; text: string }[]
  notebook_url?: string
  note?: string
  file?: string
  error?: string
}

export type Speaker = AgentId | "user" | "moderator"

export type DiscussionMessage = { speaker: Speaker; text: string; round: number; error?: string }

export type Discussion = {
  id: string
  topic: string
  participants: AgentId[]
  use_vault: boolean
  created: string
  updated?: string
  messages: DiscussionMessage[]
  summary: string | null
  round: number
  note: string | null
}

export type DiscussionSummary = {
  id: string
  topic: string
  participants: AgentId[]
  updated: string
  rounds: number
  messages: number
  note: string | null
}

export type RunRecord = {
  id: string
  started: string
  finished?: string
  prompt: string
  agent?: AgentId
  google?: boolean
  model: string
  readonly: boolean
  session_id: string | null
  thread: string | null
  status: "running" | "done" | "error" | "stopped"
  reply?: string
  result?: string
  tools?: string[]
  error?: string
  duration_ms?: number
  turns?: number
  changes?: ChangeSet | null
}

export type ThreadSummary = {
  id: string
  title: string
  turns: number
  session_id: string | null
  updated: string
  status: RunRecord["status"]
  agents?: AgentId[]
}

export type Commit = {
  sha: string
  short: string
  subject: string
  date: string
  files: string[]
  additions: number
  deletions: number
}

export type VaultStats = {
  total: number
  folders: [string, number][]
  tags: [string, number][]
  health: { orphans: number; broken_links: number; missing_frontmatter: number }
  recent: { path: string; mtime: string }[]
}

export type Status = { running: boolean; vault: string; vault_name: string }

export type GraphNode = {
  id: string
  title: string
  folder: string
  tags: string[]
  system: boolean
  ghost: boolean
}

export type GraphLink = { source: string; target: string }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as { detail?: string }).detail || res.statusText)
  return body as T
}

export const api = {
  status: () => request<Status>("/api/status"),
  actions: () => request<QuickAction[]>("/api/actions"),
  threads: () => request<ThreadSummary[]>("/api/threads"),
  thread: (id: string) => request<RunRecord[]>(`/api/threads/${encodeURIComponent(id)}`),
  history: () => request<Commit[]>("/api/history"),
  commit: (sha: string) => request<{ sha: string; diff: string }>(`/api/commit/${sha}`),
  revert: (sha: string, base?: string) =>
    request<{ ok: boolean }>(`/api/revert/${sha}${base ? `?base=${base}` : ""}`, { method: "POST" }),
  stats: () => request<VaultStats>("/api/stats"),
  graph: () => request<{ nodes: GraphNode[]; links: GraphLink[] }>("/api/graph"),
  agents: () => request<Record<AgentId, AgentInfo>>("/api/agents"),
  route: (prompt: string) => request<RouteSuggestion>(`/api/route?prompt=${encodeURIComponent(prompt)}`),
  discussions: () => request<DiscussionSummary[]>("/api/discussions"),
  discussion: (id: string) => request<Discussion>(`/api/discussions/${id}`),
  saveDiscussion: (id: string) => request<{ path: string }>(`/api/discussions/${id}/save`, { method: "POST" }),
  briefing: () => request<Briefing>("/api/briefing"),
  briefingToDaily: () => request<{ path: string }>("/api/briefing/daily-note", { method: "POST" }),
  google: () => request<GoogleStatus>("/api/google"),
  googleDiscover: () => request<GoogleStatus>("/api/google/discover", { method: "POST" }),
  schedule: () => request<Schedule>("/api/schedule"),
  setSchedule: (s: { enabled: boolean; time?: string }) =>
    request<Schedule>("/api/schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }),
  newsletters: () => request<Newsletters>("/api/newsletters"),
  roadmap: () => request<RoadmapData>("/api/roadmap"),
  toggleRoadmap: (line: number, raw: string) =>
    request<RoadmapData>("/api/roadmap/toggle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ line, raw }) }),
  setNewsletter: (email: string, status: NewsletterSource["status"]) =>
    request<NewsletterSource>("/api/newsletters/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, status }) }),
  lang: () => request<LangData>("/api/lang"),
  chess: () => request<ChessData>("/api/chess"),
  books: () => request<BooksData>("/api/books"),
  quant: () => request<QuantData>("/api/quant"),
  companyHome: () => request<CompanyHome>("/api/company"),
  hobby: (domain: HobbyDomain) => request<HobbyView>(`/api/hobby/${domain}`),
  search: (q: string) => request<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`),
  todayLogs: () => request<TodayLogs>("/api/log"),
  addLog: (kind: string, text: string) =>
    request<TodayLogs>("/api/log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text }) }),
  remote: () => request<RemoteStatus>("/api/remote"),
  remoteReset: () => request<RemoteStatus>("/api/remote/reset", { method: "POST" }),
  digest: (refresh = false) => request<Digest>(`/api/digest${refresh ? "?refresh=true" : ""}`),
  digestToDaily: () => request<{ path: string }>("/api/digest/daily", { method: "POST" }),
  hobbyThumbs: (titles: string[]) => request<Record<string, HobbyThumb>>(`/api/hobby/thumbs?titles=${encodeURIComponent(titles.join("|"))}`),
  hobbyEntry: (title: string) => request<HobbyEntry>(`/api/hobby/entry?title=${encodeURIComponent(title)}`),
  hobbySearch: (q: string) => request<{ title: string; label: string }[]>(`/api/hobby/search?q=${encodeURIComponent(q)}`),
  hobbyToggle: (domain: HobbyDomain, kind: "compare" | "saved", title: string) =>
    request<HobbyView>("/api/hobby/toggle", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain, kind, title }) }),
  hobbyCompare: () => request<HobbyCompare>("/api/hobby/compare"),
  carNews: () => request<CarNews[]>("/api/hobby/news"),
  carNewsSummarize: (link: string) =>
    request<{ text: string; note: string; at: string }>("/api/hobby/news/summarize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link }) }),
  companySearch: (q: string) => request<CompanyHit[]>(`/api/company/search?q=${encodeURIComponent(q)}`),
  company: (id: string) => request<Company>(`/api/company/get?id=${encodeURIComponent(id)}`),
  companyAction: <T,>(action: string, body: object) =>
    request<T>(`/api/company/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  quantSearch: (q: string) => request<QuantSymbol[]>(`/api/quant/search?q=${encodeURIComponent(q)}`),
  quantBacktest: (body: { symbol: string; strategy: string; params: Record<string, number>; start: string; end: string; cash: number }) =>
    request<QuantRun>("/api/quant/backtest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  quantReview: (run: QuantRun) => {
    const { bars: _b, equity: _e, bench_equity: _be, lines: _l, markers: _m, trades: _t, ...brief } = run
    return request<{ text: string }>("/api/quant/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(brief) })
  },
  quantAccount: () => request<QuantAccount>("/api/quant/account"),
  quantQuote: (symbol: string) => request<QuantQuote>(`/api/quant/quote?symbol=${encodeURIComponent(symbol)}`),
  quantOrder: (symbol: string, side: "buy" | "sell", qty: number) =>
    request<{ order: QuantOrder; account: QuantAccount }>("/api/quant/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, side, qty }) }),
  quantReset: () => request<QuantAccount>("/api/quant/reset", { method: "POST" }),
  booksAction: (action: string, body: object) =>
    request<BooksData>(`/api/books/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  chessGame: (id: string) => request<ChessGameFull>(`/api/chess/game/${id}`),
  chessReview: (id: string, summary: ChessReviewSummary) =>
    request<ChessReviewSummary>("/api/chess/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, summary }) }),
  chessRecord: (body: { rank: string; color: string; result: ChessResult; reason: string; moves: string[]; pgn: string }) =>
    request<ChessRecord>("/api/chess/record", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  lesson: (id: string) => request<Lesson>(`/api/lang/lesson/${id}`),
  makeLesson: (lang: string, level: string, topic: string) =>
    request<Lesson>("/api/lang/lesson", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang, level, topic }) }),
  langAction: <T,>(action: string, body: object) =>
    request<T>(`/api/lang/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  readList: (q: string, scope: string) => request<ReadItem[]>(`/api/read/list?q=${encodeURIComponent(q)}&scope=${scope}`),
  readNote: (path: string) => request<ReadNote>(`/api/read?path=${encodeURIComponent(path)}`),
  cards: () => request<CardBox>("/api/cards"),
  card: (stem: string) => request<Card>(`/api/cards/read?stem=${encodeURIComponent(stem)}`),
  saveCard: (c: { claim: string; body: string; links: string[]; source: string; stem?: string | null }) =>
    request<Card>("/api/cards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }),
  suggestLinks: (text: string, exclude?: string | null) =>
    request<LinkHint[]>("/api/cards/suggest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, exclude }) }),
  aiLinks: (claim: string, body: string, exclude?: string | null) =>
    request<{ links: LinkHint[]; question: string }>("/api/cards/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ claim, body, exclude }) }),
  writing: () => request<Writing>("/api/writing"),
  saveDiary: (text: string) =>
    request<Writing["diary"]>("/api/writing/diary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }),
  article: (path: string) => request<Article>(`/api/writing/article?path=${encodeURIComponent(path)}`),
  saveArticle: (a: { title: string; folder: string; body: string; tags: string[]; path?: string | null }) =>
    request<Article>("/api/writing/article", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a) }),
  world: () => request<World>("/api/world"),
  worldAction: (action: string, body: object) =>
    request<World>(`/api/world/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  shadow: () => request<Shadow>("/api/shadow"),
  renameShadow: (id: string, name: string) =>
    request<unknown>("/api/shadow/rename", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name }) }),
  vit: () => request<Vit>("/api/vit"),
  saveVitProfile: (p: Partial<VitProfile>) =>
    request<VitProfile>("/api/vit/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) }),
  vitLog: () => request<{ path: string }>("/api/vit/log", { method: "POST" }),
  vitFood: () => request<Vit>("/api/vit/food", { method: "POST" }),
  levelup: () => request<LevelUp>("/api/levelup"),
  levelupDaily: () => request<{ path: string }>("/api/levelup/daily", { method: "POST" }),
  wiki: () => request<Wiki>("/api/wiki"),
  curriculum: (domain: "science" | "car" | "drink" = "science") => request<import("@/components/knowledge-map").Curriculum>(`/api/curriculum?domain=${domain}`),
  hardknow: () => request<Hardknow>("/api/hardknow"),
  setHardStatus: (id: string, status: HardItem["status"]) =>
    request<HardItem>("/api/hardknow/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) }),
  concept: (name: string) => request<Concept>(`/api/hardknow/concept?name=${encodeURIComponent(name)}`),
  setKnown: (name: string, known: boolean) =>
    request<{ known: boolean }>("/api/hardknow/known", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, known }) }),
  frameworks: () => request<Framework[]>("/api/frameworks"),
  folders: () => request<string[]>("/api/folders"),
  researchList: () => request<ResearchSummary[]>("/api/research"),
  research: (id: string) => request<Research>(`/api/research/${id}`),
  createResearch: (body: { topic: string; framework: string; focus: string; custom_sections?: string[] }) =>
    request<Research>("/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  saveDraft: (id: string, draft: string, used: string[]) =>
    request<{ ok: boolean }>(`/api/research/${id}/draft`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft, used }) }),
  saveResearchNote: (id: string, body: { title: string; folder: string; tags: string[]; with_sources: boolean; with_related: boolean }) =>
    request<{ path: string }>(`/api/research/${id}/save`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  nlmStatus: () => request<{ ok: boolean; message: string | null; kinds: Record<NlmKind, string> }>("/api/notebooklm"),
  nlmJobs: () => request<NlmJob[]>("/api/notebooklm/jobs"),
  nlmStart: (body: { title: string; notes: string[]; kind: NlmKind; instructions: string }) =>
    request<NlmJob>("/api/notebooklm/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  stop: () => request<{ stopped: string[] }>("/api/stop", { method: "POST" }),
}

export function gmailUrl(threadId?: string) {
  return threadId ? `https://mail.google.com/mail/u/0/#all/${threadId}` : "https://mail.google.com/"
}

/** obsidian:// link that opens a vault-relative note in the Obsidian app. */
export function obsidianUrl(vaultName: string, path: string) {
  return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(path.replace(/\.md$/, ""))}`
}
