// The web version's stand-in for dashboard.py: the same calls as lib/api.ts, answered from this browser.
import { addLog, levelupView, removeLog, search, todayLogs, worldAction, worldView } from "@/static/game"
import { saveProfile, setFood, vitView } from "@/static/vit"
import type { Nutrients, VitProfile } from "@/lib/api"

export const staticApi = {
  levelup: async () => levelupView(),
  world: async () => worldView(),
  worldAction: async (action: string, body: object) => worldAction(action, body),
  todayLogs: async () => todayLogs(),
  addLog: async (kind: string, text: string) => addLog(kind, text),
  removeLog: async (index: number) => removeLog(index),
  search: async (q: string) => search(q),
  vit: async () => vitView(),
  saveVitProfile: async (p: Partial<VitProfile>) => saveProfile(p),
  setFood: async (line: string, n: Partial<Nutrients>) => setFood(line, n),
}
