import { AsteriskSimpleIcon, SparkleIcon, UserIcon, UsersThreeIcon } from "@phosphor-icons/react"
import type { Speaker } from "@/lib/api"
import { cn } from "@/lib/utils"

export const SPEAKER_LABEL: Record<Speaker, string> = {
  claude: "Claude",
  gemini: "Gemini",
  user: "你",
  moderator: "主持人",
}

/** Neutral glyph per speaker — identity is carried by the label next to it, not by brand colour. */
export function AgentMark({ speaker, className }: { speaker: Speaker; className?: string }) {
  const Glyph = { claude: AsteriskSimpleIcon, gemini: SparkleIcon, user: UserIcon, moderator: UsersThreeIcon }[speaker]
  return (
    <span
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-[6px]",
        speaker === "claude" && "bg-ink text-canvas",
        speaker === "gemini" && "border border-line-strong bg-surface text-ink",
        speaker === "moderator" && "bg-subtle text-ink-muted",
        speaker === "user" && "bg-subtle text-ink-muted",
        className,
      )}
      aria-hidden
    >
      <Glyph weight={speaker === "gemini" ? "fill" : "bold"} className="size-3" />
    </span>
  )
}
