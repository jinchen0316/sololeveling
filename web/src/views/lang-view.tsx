import { useCallback, useEffect, useState } from "react"
import { ArrowLeftIcon, ArrowSquareOutIcon, CardsIcon, CheckCircleIcon, PlayIcon, SpeakerHighIcon, XCircleIcon } from "@phosphor-icons/react"
import { toast } from "sonner"
import { ThinkingOrb } from "thinking-orbs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Bar, Win } from "@/components/world-ui"
import { api, obsidianUrl, type LangCard, type LangData, type LangInfo, type Lesson } from "@/lib/api"
import { renderMarkdown } from "@/lib/markdown"
import { cn } from "@/lib/utils"
import { notify } from "@/lib/world"

/** Read aloud with the browser's own voices (free, offline-capable). */
function speak(text: string, lang: string) {
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    u.rate = 0.9
    window.speechSynthesis.speak(u)
  } catch {
    toast.error("這個瀏覽器不支援朗讀")
  }
}

function Speak({ text, lang }: { text: string; lang: string }) {
  return (
    <button type="button" onClick={() => speak(text, lang)} className="hud-icon !size-6 shrink-0" title="朗讀" aria-label={`朗讀 ${text}`}>
      <SpeakerHighIcon className="size-3.5" />
    </button>
  )
}

function Quiz({ l, speech, onDone }: { l: Lesson; speech: string; onDone: () => void }) {
  const [answers, setAnswers] = useState<string[]>(() => l.quiz.map(() => ""))
  const [result, setResult] = useState<{ correct: number; total: number; marks: boolean[] } | null>(null)
  const submit = async () => {
    try {
      const r = await api.langAction<{ correct: number; total: number; marks: boolean[] }>("submit", { lesson: l.id, answers })
      setResult(r)
      notify(`測驗完成：${r.correct} / ${r.total}`, `+${10 + 2 * r.correct} 魅力經驗，單字已加入複習`)
      onDone()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Win code="QUIZ" title={`測驗（${l.quiz.length} 題）`} aside={result && <span className="sys-glow-text font-mono">{result.correct} / {result.total}</span>}>
      <ol className="space-y-5">
        {l.quiz.map((q, i) => {
          const mark = result?.marks[i]
          return (
            <li key={i}>
              <p className="flex gap-2 text-[14.5px]">
                <span className="font-mono text-[rgb(94_203_255)]">{i + 1}.</span>
                <span className="flex-1">{q.q}</span>
                {result && (mark ? <CheckCircleIcon weight="fill" className="size-5 text-[rgb(140_230_180)]" /> : <XCircleIcon weight="fill" className="size-5 text-[rgb(255_127_142)]" />)}
              </p>
              {q.type === "choice" ? (
                <div className="mt-2 grid gap-1.5 pl-6 sm:grid-cols-2">
                  {q.options.map((o) => (
                    <button
                      key={o}
                      type="button"
                      disabled={Boolean(result)}
                      onClick={() => setAnswers(answers.map((a, j) => (j === i ? o : a)))}
                      className={cn(
                        "hud-slot px-3 py-2 text-left text-[13.5px]",
                        answers[i] === o && "on",
                        result && o === q.answer && "!bg-[rgb(140_230_180/0.2)]",
                      )}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              ) : (
                <input
                  value={answers[i]}
                  disabled={Boolean(result)}
                  onChange={(e) => setAnswers(answers.map((a, j) => (j === i ? e.target.value : a)))}
                  placeholder="填入答案"
                  className="hud-input mt-2 ml-6 h-9 w-[calc(100%-1.5rem)] max-w-md"
                />
              )}
              {result && (
                <p className="mt-2 flex items-start gap-2 pl-6 text-[12.5px] text-[rgb(219_232_255/0.7)]">
                  <span>答案：<b className="text-white">{q.answer}</b>{q.explain ? `　${q.explain}` : ""}</span>
                  <Speak text={q.answer} lang={speech} />
                </p>
              )}
            </li>
          )
        })}
      </ol>
      {!result && (
        <div className="mt-5 flex justify-end">
          <Button onClick={submit} disabled={answers.some((a) => !a.trim())}>交卷</Button>
        </div>
      )}
    </Win>
  )
}

function LessonView({ l, info, vaultName, onBack, onDone }: { l: Lesson; info: LangInfo; vaultName: string; onBack: () => void; onDone: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="hud-icon" aria-label="回課程列表"><ArrowLeftIcon className="size-4" /></button>
        <span className="shadow-rank text-[11px]">{l.level}</span>
        <h2 className="sys-glow-text text-[20px] font-semibold">{l.title}</h2>
        <span className="flex-1" />
        <a href={obsidianUrl(vaultName, l.note)} className="hud-icon" title="在 Obsidian 開啟這堂課"><ArrowSquareOutIcon className="size-4" /></a>
      </div>
      <p className="text-[14px] text-[rgb(219_232_255/0.75)]">{l.intro}</p>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Win code="LESSON" title="課程">
          <div className="space-y-6">
            {l.sections.map((s, i) => (
              <section key={i}>
                <h3 className="mb-2 text-[16px] font-semibold text-white">{s.heading}</h3>
                <div className="prose-agent text-[14.5px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(s.body) }} />
              </section>
            ))}
          </div>
        </Win>
        <Win code="VOCAB" title={`單字（${l.vocab.length}）`}>
          <ul className="space-y-3">
            {l.vocab.map((v) => (
              <li key={v.word} className="border-b border-[rgb(94_203_255/0.12)] pb-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-[16px] font-semibold">{v.word}</span>
                  {v.reading && <span className="text-[12px] text-[rgb(219_232_255/0.55)]">{v.reading}</span>}
                  <span className="flex-1" />
                  <Speak text={v.word} lang={info.speech} />
                </div>
                <p className="text-[13px] text-[rgb(219_232_255/0.8)]">{v.meaning}</p>
                {v.example && (
                  <p className="mt-1 flex items-start gap-2 text-[12.5px] text-[rgb(219_232_255/0.6)]">
                    <span className="flex-1">{v.example}{v.example_zh && <span className="block text-[rgb(219_232_255/0.45)]">{v.example_zh}</span>}</span>
                    <Speak text={v.example} lang={info.speech} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Win>
      </div>
      <Quiz l={l} speech={info.speech} onDone={onDone} />
    </div>
  )
}

function Review({ info, onChange }: { info: LangInfo; onChange: () => void }) {
  const [i, setI] = useState(0)
  const [flip, setFlip] = useState(false)
  const card: LangCard | undefined = info.due[i]
  if (!info.due.length) return <p className="text-[13px] text-[rgb(219_232_255/0.5)]">今天沒有要複習的單字。做完課程測驗後，單字會進來這裡。</p>
  if (!card) return <p className="text-[13px] text-[rgb(140_230_180)]">今天的複習完成了！</p>
  const answer = async (known: boolean) => {
    await api.langAction("review", { id: card.id, known }).catch((e: Error) => toast.error(e.message))
    setFlip(false)
    setI(i + 1)
    if (i + 1 >= info.due.length) onChange()
  }
  return (
    <div>
      <p className="mb-2 text-[12px] text-[rgb(219_232_255/0.55)]">{i + 1} / {info.due.length} · 第 {card.box} 盒</p>
      <button type="button" onClick={() => setFlip(!flip)} className="job-card block min-h-[150px] w-full p-5 text-center">
        <span className="block text-[26px] font-semibold">{card.word}</span>
        {flip ? (
          <>
            {card.reading && <span className="mt-1 block text-[13px] text-[rgb(219_232_255/0.6)]">{card.reading}</span>}
            <span className="mt-2 block text-[16px] text-[rgb(94_203_255)]">{card.meaning}</span>
            {card.example && <span className="mt-2 block text-[12.5px] text-[rgb(219_232_255/0.6)]">{card.example}</span>}
          </>
        ) : (
          <span className="mt-3 block text-[12px] text-[rgb(219_232_255/0.4)]">點一下看意思</span>
        )}
      </button>
      <div className="mt-3 flex items-center gap-2">
        <Speak text={card.word} lang={info.speech} />
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => answer(false)}>還不熟</Button>
        <Button size="sm" onClick={() => answer(true)}>記得</Button>
      </div>
    </div>
  )
}

export function LangView({ vaultName, busy }: { vaultName: string; busy: boolean }) {
  const [d, setD] = useState<LangData | null>(null)
  const [code, setCode] = useState<LangInfo["code"]>("en")
  const [open, setOpen] = useState<Lesson | null>(null)
  const [making, setMaking] = useState<string | null>(null)
  const [custom, setCustom] = useState("")

  const load = useCallback(() => api.lang().then(setD, (e: Error) => toast.error("無法讀取", { description: e.message })), [])
  useEffect(() => {
    load()
  }, [load])
  if (!d) return <div className="p-6"><Skeleton className="h-96 bg-subtle" /></div>
  const info = d.langs.find((l) => l.code === code)!

  const start = async (topic: string) => {
    const have = info.lessons.find((l) => l.level === info.level && l.topic === topic)
    try {
      if (have) return setOpen(await api.lesson(have.id))
      setMaking(topic)
      const l = await api.makeLesson(code, info.level, topic)
      setOpen(l)
      load()
    } catch (e) {
      toast.error("無法開課", { description: (e as Error).message })
    } finally {
      setMaking(null)
    }
  }
  const setLevel = async (level: string) => setD(await api.langAction<LangData>("level", { lang: code, level }))

  const topics = info.syllabus[info.level] ?? []
  const done = (t: string) => info.lessons.find((l) => l.level === info.level && l.topic === t)
  const customDone = info.lessons.filter((l) => l.level === info.level && !topics.includes(l.topic))

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-4 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-1.5">
          {d.langs.map((l) => (
            <button key={l.code} type="button" onClick={() => { setCode(l.code); setOpen(null) }} className={cn("hud-slot px-4 py-2 text-[14px]", code === l.code && "on")}>
              {l.name}
              <span className="sys-label ml-2 text-[9px] opacity-70">{l.code}</span>
            </button>
          ))}
          <span className="flex-1" />
          <span className="text-[12px] text-[rgb(219_232_255/0.55)]">今天語言測驗 +{d.today_xp} 魅力經驗</span>
        </div>

        {open ? (
          <LessonView l={open} info={info} vaultName={vaultName} onBack={() => setOpen(null)} onDone={load} />
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <Win
                code="COURSE"
                title={`${info.name}課程`}
                aside={
                  <span className="flex gap-1">
                    {info.levels.map((lv) => (
                      <button key={lv} type="button" onClick={() => setLevel(lv)} className={cn("hud-slot px-2 py-1 font-mono text-[11.5px]", info.level === lv && "on")}>
                        {lv}
                      </button>
                    ))}
                  </span>
                }
              >
                {making && (
                  <p className="mb-3 flex items-center gap-2 text-[13px] text-[rgb(219_232_255/0.7)]" aria-live="polite">
                    <ThinkingOrb state="composing" size={20} theme="auto" />
                    正在為你編寫「{making}」這堂課… 約 30–60 秒
                  </p>
                )}
                <ul className="grid gap-2 sm:grid-cols-2">
                  {topics.map((t, i) => {
                    const l = done(t)
                    return (
                      <li key={t}>
                        <button type="button" disabled={Boolean(making) || busy} onClick={() => start(t)} className="job-card flex w-full items-start gap-3 p-3 text-left">
                          <span className="font-mono text-[12px] text-[rgb(94_203_255)]">{String(i + 1).padStart(2, "0")}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px]">{t}</span>
                            <span className="block text-[11.5px] text-[rgb(219_232_255/0.5)]">
                              {l ? (l.best === null ? "已開課，還沒測驗" : `最佳 ${l.best}%`) : "點一下開課"}
                            </span>
                          </span>
                          {l?.best != null ? <CheckCircleIcon weight="fill" className="size-5 text-[rgb(140_230_180)]" /> : <PlayIcon className="size-4 opacity-60" />}
                        </button>
                      </li>
                    )
                  })}
                  {customDone.map((l) => (
                    <li key={l.id}>
                      <button type="button" onClick={() => start(l.topic)} className="job-card flex w-full items-start gap-3 p-3 text-left">
                        <span className="font-mono text-[12px] text-[rgb(255_210_120)]">＋</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px]">{l.topic}</span>
                          <span className="block text-[11.5px] text-[rgb(219_232_255/0.5)]">{l.best === null ? "自訂主題" : `最佳 ${l.best}%`}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <form
                  className="mt-4 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (custom.trim()) void start(custom.trim()).then(() => setCustom(""))
                  }}
                >
                  <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="想學其他主題？例如：機場報到、日劇常用語" className="hud-input h-9 min-w-0 flex-1" />
                  <Button type="submit" size="sm" className="h-9" disabled={!custom.trim() || Boolean(making) || busy}>開課</Button>
                </form>
              </Win>

              <div className="space-y-4">
                <Win code="PROGRESS" title="學習進度">
                  <dl className="grid grid-cols-3 gap-3 text-center">
                    <div><dt className="sys-label text-[9px]">lessons</dt><dd className="font-mono text-[20px]">{info.lessons.length}</dd></div>
                    <div><dt className="sys-label text-[9px]">quiz avg</dt><dd className="font-mono text-[20px]">{info.avg === null ? "—" : `${info.avg}%`}</dd></div>
                    <div><dt className="sys-label text-[9px]">words</dt><dd className="font-mono text-[20px]">{info.words}</dd></div>
                  </dl>
                  <p className="mt-3 text-[12px] text-[rgb(219_232_255/0.55)]">熟練（第 4 盒以上）{info.mastered} / {info.words}</p>
                  <div className="mt-1.5"><Bar pct={info.words ? (info.mastered / info.words) * 100 : 0} /></div>
                </Win>
                <Win code="REVIEW" title="單字複習" aside={<CardsIcon className="size-4 opacity-70" />}>
                  <Review key={`${code}-${info.due.length}`} info={info} onChange={load} />
                </Win>
              </div>
            </div>
            <p className="text-[11.5px] text-[rgb(219_232_255/0.45)]">
              課程由 AI 編寫，存在 AI/語言/，僅供學習參考。每份測驗 +10 魅力經驗、每答對一題再 +2；朗讀使用瀏覽器內建語音。
            </p>
          </>
        )}
      </div>
    </div>
  )
}
