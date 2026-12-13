import { useEffect, useState } from "react"
import { viewEnabled } from "@/lib/features"

// Tiny hash router: #/today (default), #/chat/<thread>, #/discuss/<id>, #/studio/<note>, #/graph, #/vault, #/changes/<sha>
export type Route =
  | { view: "today" }
  | { view: "chat"; thread?: string }
  | { view: "discuss"; id?: string }
  | { view: "studio"; note?: string }
  | { view: "compose"; id?: string }
  | { view: "newsletters" }
  | { view: "hardknow" }
  | { view: "wiki" }
  | { view: "vit" }
  | { view: "shadow" }
  | { view: "gates" }
  | { view: "skills" }
  | { view: "shop" }
  | { view: "showroom" }
  | { view: "writing" }
  | { view: "lang" }
  | { view: "cards" }
  | { view: "books" }
  | { view: "research" }
  | { view: "company"; id?: string }
  | { view: "quant" }
  | { view: "cars"; id?: string }
  | { view: "carcompare" }
  | { view: "carknow" }
  | { view: "carnews" }
  | { view: "drinks"; id?: string }
  | { view: "drinkknow" }
  | { view: "paper" }
  | { view: "changes"; sha?: string }
  | { view: "graph" }
  | { view: "vault" }

function parse(hash: string): Route {
  const [view, ...rest] = hash.replace(/^#\/?/, "").split("/")
  if (!viewEnabled(view)) return { view: "today" }
  const id = rest.length ? decodeURIComponent(rest.join("/")) : undefined
  switch (view) {
    case "chat":
      return { view, thread: id }
    case "discuss":
      return { view, id }
    case "studio":
      return { view, note: id }
    case "compose":
      return { view, id }
    case "company":
    case "cars":
    case "drinks":
      return { view, id }
    case "changes":
      return { view, sha: id }
    case "graph":
    case "vault":
    case "newsletters":
    case "hardknow":
    case "wiki":
    case "vit":
    case "shadow":
    case "gates":
    case "skills":
    case "shop":
    case "showroom":
    case "writing":
    case "lang":
    case "cards":
    case "books":
    case "research":
    case "quant":
    case "carcompare":
    case "carknow":
    case "carnews":
    case "drinkknow":
    case "paper":
      return { view }
    default:
      return { view: "today" }
  }
}

export function href(route: Route): string {
  switch (route.view) {
    case "chat":
      return route.thread ? `#/chat/${encodeURIComponent(route.thread)}` : "#/chat"
    case "discuss":
      return route.id ? `#/discuss/${route.id}` : "#/discuss"
    case "studio":
      return route.note ? `#/studio/${encodeURIComponent(route.note)}` : "#/studio"
    case "compose":
      return route.id ? `#/compose/${route.id}` : "#/compose"
    case "company":
    case "cars":
    case "drinks":
      return route.id ? `#/${route.view}/${encodeURIComponent(route.id)}` : `#/${route.view}`
    case "changes":
      return route.sha ? `#/changes/${route.sha}` : "#/changes"
    default:
      return `#/${route.view}`
  }
}

export function navigate(route: Route, opts: { replace?: boolean } = {}) {
  if (opts.replace) {
    // Swap the current entry so Back doesn't bounce into an automatic redirect.
    history.replaceState(null, "", href(route))
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  } else {
    window.location.hash = href(route)
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parse(window.location.hash))
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return route
}
