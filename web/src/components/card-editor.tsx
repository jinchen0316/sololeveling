import { useEffect, useRef, useState } from "react"
import { FloppyDiskIcon, LinkIcon, PlusIcon, SparkleIcon, XIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { api, type Card, type LinkHint } from "@/lib/api"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

const KIND_TONE: Record<string, string> = { 卡片: "text-[rgb(255_210_120)]", 我的筆記: "text-[rgb(140_230_180)]", Wiki: "text-[rgb(170_130_255)]" }

/**
 * 永久卡片: one idea per card, written as a claim, linked to at least one existing note.
 * The AI only suggests links and asks a question — the words are the user's.
 */
export function CardEditor({ openStem, insert, onSaved }: {
  openStem: { stem: string; n: number } | null
  insert: { text: string; n: number } | null
  onSaved: () => void
}) {
  const [stem, setStem] = useState<string | null>(null)
  const [claim, setClaim] = useState("")
  const [body, setBody] = useState("")
  const [source, setSource] = useState("")
  const [links, setLinks] = useState<string[]>([])
  const [hints, setHints] = useState<LinkHint[]>([])
  const [ai, setAi] = useState<{ links: LinkHint[]; question: string } | null>(null)
  const [thinking, setThinking] = useState(false)
  const [saving, setSaving] = useState(false)
  const timer = useRef<number>(0)

  // Instant local suggestions while typing.
  useEffect(() => {
    window.clearTimeout(timer.current)
    const text = `${claim}\n${body}`.trim()
    if (text.length < 6) return setHints([])
    timer.current = window.setTimeout(() => api.suggestLinks(text, stem).then(setHints, () => setHints([])), 500)
    return () => window.clearTimeout(timer.current)
  }, [claim, body, stem])

  useEffect(() => {
    if (!openStem) return
    api.card(openStem.stem).then((c) => {
      setStem(c.stem)
      setClaim(c.title)
      const text = (c.body ?? "").replace(/^#\s.+\n+/, "")
      setBody(text.split(/\n## 連結\n/)[0].trim())
      setLinks(c.links)
      setSource(c.source)
      setAi(null)
    }, (e: Error) => toast.error(e.message))
  }, [openStem])

  // From the reader: a [[link]] becomes a link chip; anything else becomes the card's source.
  useEffect(() => {
    if (!insert) return
    const m = insert.text.match(/^\[\[(.+)\]\]$/)
    if (m) addLink(m[1])
    else setSource(insert.text)
  }, [insert]) // eslint-disable-line react-hooks/exhaustive-deps

  const addLink = (s: string) => setLinks((l) => (l.includes(s) ? l : [...l, s]))
  const fresh = () => {
    setStem(null)
    setClaim("")
    setBody("")
    setSource("")
    setLinks([])
    setAi(null)
  }
  const askAi = async () => {
    setThinking(true)
    try {
      setAi(await api.aiLinks(claim, body, stem))
    } catch (e) {
      toast.error("AI 找連結失敗", { description: (e as Error).message })
    } finally {
      setThinking(false)
    }
  }
  const save = async () => {
    setSaving(true)
    try {
      const c: Card = await api.saveCard({ claim, body, links, source, stem })
      setStem(c.stem)
      notify(stem ? "卡片已更新" : "新卡片放進卡片盒", c.stem)
      onSaved()
    } catch (e) {
      toast.error("存不了", { description: (e as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const shown = hints.filter((h) => !links.includes(h.stem))

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <span className="text-[13px] text-[rgb(219_232_255/0.8)]">{stem ? `編輯 ${stem.slice(0, 12)}` : "新卡片"}</span>
        <span className="flex-1" />
        <button type="button" onClick={fresh} className="hud-icon" title="新卡片"><PlusIcon className="size-4" /></button>
      </div>
      <input value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="一句話寫下你的主張（例如：心理安全感是 AI 導入的隱形成本）" className="hud-input h-10 text-[15.5px] font-semibold" />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="用自己的話說明：為什麼這樣想？證據或例子是什麼？在什麼條件下不成立？一張卡只寫一個想法。"
        className="hud-input min-h-[170px] w-full flex-1 resize-none py-3 text-[14.5px] leading-[1.8]"
      />
      <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="出處（選填；從右邊讀到的東西可以一鍵帶入）" className="hud-input h-8" />

      <div>
        <p className="sys-label mb-1">links · 至少一個</p>
        <div className="flex min-h-7 flex-wrap gap-1">
          {links.map((l) => (
            <span key={l} className="sys-badge inline-flex items-center gap-1 px-2 py-0.5 text-[12px]">
              <LinkIcon className="size-3" />{l}
              <button type="button" onClick={() => setLinks(links.filter((x) => x !== l))} aria-label={`移除 ${l}`}><XIcon className="size-3" /></button>
            </span>
          ))}
          {!links.length && <span className="text-[12px] text-[rgb(219_232_255/0.45)]">從下面的建議挑，或在右邊讀到的筆記按 🔗</span>}
        </div>
      </div>

      <div className="min-h-0 overflow-y-auto border-t border-[rgb(94_203_255/0.2)] pt-2" style={{ maxHeight: 190 }}>
        <div className="mb-1 flex items-center gap-2">
          <p className="sys-label flex-1">可能相關</p>
          <button type="button" onClick={askAi} disabled={thinking || claim.trim().length < 4} className="sys-label flex items-center gap-1 hover:text-white disabled:opacity-40">
            <SparkleIcon className="size-3.5" />ai 找連結
          </button>
        </div>
        {thinking && <p className="flex items-center gap-2 text-[12px] text-[rgb(219_232_255/0.6)]"><ThinkingOrb state="weaving" size={20} theme="auto" />正在讀你的卡片…</p>}
        {ai && (
          <div className="mb-2 space-y-1">
            {ai.question && <p className="text-[12.5px] text-[rgb(255_210_120)]">？{ai.question}</p>}
            {ai.links.map((h) => (
              <button key={h.stem} type="button" onClick={() => addLink(h.stem)} disabled={links.includes(h.stem)}
                className={cn("hud-slot block w-full px-2 py-1.5 text-left", links.includes(h.stem) && "opacity-40")}>
                <span className="text-[12.5px]"><span className="sys-label mr-1.5 !text-[rgb(255_210_120)]">{h.relation}</span>{h.stem}</span>
                <span className="block text-[11.5px] text-[rgb(219_232_255/0.55)]">{h.why}</span>
              </button>
            ))}
          </div>
        )}
        <div className="space-y-1">
          {shown.map((h) => (
            <button key={h.path} type="button" onClick={() => addLink(h.stem)} className="hud-slot block w-full px-2 py-1.5 text-left">
              <span className="text-[12.5px]"><span className={cn("mr-1.5 text-[11px]", KIND_TONE[h.kind])}>{h.kind}</span>{h.stem}</span>
              <span className="block truncate text-[11px] text-[rgb(219_232_255/0.45)]">{h.snippet}</span>
            </button>
          ))}
          {!shown.length && !ai && <p className="text-[12px] text-[rgb(219_232_255/0.4)]">寫幾句之後，這裡會列出可能相關的卡片和筆記。</p>}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <p className="flex-1 text-[11px] text-[rgb(219_232_255/0.45)]">存在 卡片盒/，檔名會自動加上編號。</p>
        <Button size="sm" onClick={save} disabled={saving || !claim.trim()}>
          <FloppyDiskIcon />
          {saving ? "存檔中…" : stem ? "存檔" : "放進卡片盒"}
        </Button>
      </div>
    </div>
  )
}
