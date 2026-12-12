import { useEffect, useState } from "react"

// "hud" is the 系統 theme: the whole dashboard as a holographic status window (dark underneath).
export type ThemePref = "hud" | "system" | "light" | "dark"
const KEY = "vault-agent-theme-v2" // v2: the 系統 theme became the default
const ORDER: ThemePref[] = ["hud", "system", "light", "dark"]

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY) as ThemePref | null
    return v && ORDER.includes(v) ? v : "hud"
  } catch {
    return "hud"
  }
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(read)

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      const root = document.documentElement
      root.classList.toggle("dark", pref === "hud" || pref === "dark" || (pref === "system" && media.matches))
      root.classList.toggle("theme-hud", pref === "hud")
    }
    apply()
    try {
      localStorage.setItem(KEY, pref)
    } catch {
      /* storage may be unavailable */
    }
    media.addEventListener("change", apply)
    return () => media.removeEventListener("change", apply)
  }, [pref])

  const cycle = () => setPref((p) => ORDER[(ORDER.indexOf(p) + 1) % ORDER.length])
  return { pref, cycle }
}
