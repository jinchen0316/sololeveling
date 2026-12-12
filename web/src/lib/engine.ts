// Stockfish (lite, single-threaded WASM) in a Web Worker. Served from web/public/engine/.
// Requests are queued so a hint and the opponent's move never talk over each other.

export type Think = { skill: number; depth: number; movetime: number }

export class Engine {
  private w: Worker
  private chain: Promise<unknown> = Promise.resolve()
  private ready: Promise<void>

  constructor() {
    this.w = new Worker("/engine/stockfish-18-lite-single.js")
    this.ready = this.until("uciok", "uci").then(() => this.until("readyok", "isready")).then(() => undefined)
  }

  private until(token: string, cmd?: string): Promise<string> {
    return new Promise((resolve) => {
      const on = (e: MessageEvent) => {
        const line = String(e.data)
        if (line.startsWith(token)) {
          this.w.removeEventListener("message", on)
          resolve(line)
        }
      }
      this.w.addEventListener("message", on)
      if (cmd) this.w.postMessage(cmd)
    })
  }

  newGame() {
    this.chain = this.chain.then(() => this.ready).then(() => {
      this.w.postMessage("ucinewgame")
      return this.until("readyok", "isready")
    })
  }

  /** Best move in UCI form (e2e4, e7e8q) for the position. */
  best(fen: string, t: Think): Promise<string> {
    const run = async () => {
      await this.ready
      this.w.postMessage(`setoption name Skill Level value ${t.skill}`)
      this.w.postMessage(`position fen ${fen}`)
      const line = await this.until("bestmove", `go depth ${t.depth} movetime ${t.movetime}`)
      return line.split(/\s+/)[1] ?? ""
    }
    const p = this.chain.then(run)
    this.chain = p.catch(() => undefined)
    return p
  }

  /** Full-strength evaluation of a position, from the side to move: centipawns (mate as ±10000 − 10·plies) and the main line. */
  analyze(fen: string, depth = 12, movetime = 350): Promise<{ cp: number; best: string; pv: string[] }> {
    const run = async () => {
      await this.ready
      this.w.postMessage("setoption name Skill Level value 20")
      this.w.postMessage(`position fen ${fen}`)
      let cp = 0
      let pv: string[] = []
      const best = await new Promise<string>((resolve) => {
        const on = (e: MessageEvent) => {
          const line = String(e.data)
          if (line.startsWith("info") && line.includes(" score ")) {
            const m = line.match(/score (cp|mate) (-?\d+)/)
            if (m) cp = m[1] === "cp" ? Number(m[2]) : Math.sign(Number(m[2]) || -1) * (10000 - Math.abs(Number(m[2])) * 10)
            const p = line.match(/ pv (.+)$/)
            if (p) pv = p[1].trim().split(/\s+/)
          } else if (line.startsWith("bestmove")) {
            this.w.removeEventListener("message", on)
            resolve(line.split(/\s+/)[1] ?? "")
          }
        }
        this.w.addEventListener("message", on)
        this.w.postMessage(`go depth ${depth} movetime ${movetime}`)
      })
      return { cp, best: best === "(none)" ? "" : best, pv }
    }
    const p = this.chain.then(run)
    this.chain = p.catch(() => undefined)
    return p
  }

  stop() {
    this.w.terminate()
  }
}
