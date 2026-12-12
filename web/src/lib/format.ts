import type { OrbState } from "thinking-orbs"

// Claude names vault tools mcp__obsidian-vault__x; Gemini uses obsidian-vault__x or the bare name.
const VAULT_TOOL = /^(mcp__)?obsidian-vault__/

type ToolMeta = { label: string; running: string; orb: OrbState }

const TOOLS: Record<string, ToolMeta> = {
  search_notes: { label: "搜尋筆記", running: "正在搜尋筆記", orb: "searching" },
  read_note: { label: "讀取筆記", running: "正在閱讀筆記", orb: "connecting" },
  list_notes: { label: "列出筆記", running: "正在瀏覽資料夾", orb: "searching" },
  get_graph: { label: "查看連結", running: "正在追蹤連結", orb: "connecting" },
  create_note: { label: "建立筆記", running: "正在撰寫筆記", orb: "composing" },
  append_to_note: { label: "追加內容", running: "正在撰寫筆記", orb: "composing" },
  move_note: { label: "移動筆記", running: "正在整理筆記", orb: "shaping" },
  vault_health: { label: "知識庫健檢", running: "正在檢查知識庫", orb: "solving" },
  list_tags: { label: "統計標籤", running: "正在統計標籤", orb: "searching" },
  Read: { label: "讀取檔案", running: "正在閱讀檔案", orb: "connecting" },
  Edit: { label: "編輯檔案", running: "正在修改檔案", orb: "composing" },
  Write: { label: "寫入檔案", running: "正在寫入檔案", orb: "composing" },
  Glob: { label: "尋找檔案", running: "正在尋找檔案", orb: "searching" },
  Grep: { label: "搜尋內容", running: "正在搜尋內容", orb: "searching" },
  WebFetch: { label: "讀取網頁", running: "正在讀取網頁", orb: "weaving" },
  WebSearch: { label: "網路搜尋", running: "正在搜尋網路", orb: "searching" },
  ToolSearch: { label: "載入工具", running: "正在準備工具", orb: "working" },
  // Gemini CLI built-ins
  read_file: { label: "讀取檔案", running: "正在閱讀檔案", orb: "connecting" },
  read_many_files: { label: "讀取多個檔案", running: "正在閱讀檔案", orb: "connecting" },
  write_file: { label: "寫入檔案", running: "正在寫入檔案", orb: "composing" },
  replace: { label: "編輯檔案", running: "正在修改檔案", orb: "composing" },
  glob: { label: "尋找檔案", running: "正在尋找檔案", orb: "searching" },
  list_directory: { label: "瀏覽資料夾", running: "正在瀏覽資料夾", orb: "searching" },
  search_file_content: { label: "搜尋內容", running: "正在搜尋內容", orb: "searching" },
  grep: { label: "搜尋內容", running: "正在搜尋內容", orb: "searching" },
  google_web_search: { label: "Google 搜尋", running: "正在搜尋 Google", orb: "searching" },
  web_fetch: { label: "讀取網頁", running: "正在讀取網頁", orb: "weaving" },
  // Antigravity CLI built-ins
  view_file: { label: "讀取檔案", running: "正在閱讀檔案", orb: "connecting" },
  list_dir: { label: "瀏覽資料夾", running: "正在瀏覽資料夾", orb: "searching" },
  find_by_name: { label: "尋找檔案", running: "正在尋找檔案", orb: "searching" },
  grep_search: { label: "搜尋內容", running: "正在搜尋內容", orb: "searching" },
  search_web: { label: "Google 搜尋", running: "正在搜尋網路", orb: "searching" },
  read_url_content: { label: "讀取網頁", running: "正在讀取網頁", orb: "weaving" },
  write_to_file: { label: "寫入檔案", running: "正在寫入檔案", orb: "composing" },
  replace_file_content: { label: "編輯檔案", running: "正在修改檔案", orb: "composing" },
  multi_replace_file_content: { label: "編輯檔案", running: "正在修改檔案", orb: "composing" },
}

export function toolMeta(name: string): ToolMeta {
  const key = name.replace(VAULT_TOOL, "")
  return TOOLS[key] ?? { label: key, running: `正在使用 ${key}`, orb: "working" }
}

/** Pick the most telling argument of a tool call for a one-line hint. */
export function toolHint(rawInput: string): string {
  try {
    const input = JSON.parse(rawInput) as Record<string, unknown>
    const value = input.query ?? input.path ?? input.file_path ?? input.url ?? input.pattern ?? input.new_path
    return value ? String(value) : ""
  } catch {
    return ""
  }
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime()
  const mins = Math.round((Date.now() - then) / 60000)
  if (mins < 1) return "剛剛"
  if (mins < 60) return `${mins} 分鐘前`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} 小時前`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} 天前`
  return new Date(iso).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" })
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 5) return "夜深了"
  if (h < 11) return "早安"
  if (h < 14) return "午安"
  if (h < 18) return "下午好"
  return "晚安"
}

/** "agent: 2026-10-17 11:00 (3 files)" → a readable commit title. */
export function commitTitle(subject: string): string {
  if (/^agent: .*stopped run/.test(subject)) return "Agent 修改（中途停止）"
  if (/\((Gemini)\)$/.test(subject)) return "Gemini 修改"
  if (/\(每日簡報\)$/.test(subject)) return "每日簡報"
  if (/\(討論筆記\)$/.test(subject)) return "討論存成筆記"
  if (/\(NotebookLM/.test(subject)) return "NotebookLM 作品"
  if (subject.startsWith("手動修改")) return "你的手動修改"
  if (subject.startsWith("agent:")) return "Claude 修改"
  if (subject.startsWith("Revert ")) return "還原變更"
  if (subject.startsWith("Reapply ")) return "重新套用變更"
  return subject
}

export const FILE_STATUS: Record<string, { label: string; tone: string }> = {
  A: { label: "新增", tone: "text-positive" },
  M: { label: "修改", tone: "text-caution" },
  D: { label: "刪除", tone: "text-negative" },
  R: { label: "移動", tone: "text-info" },
}
