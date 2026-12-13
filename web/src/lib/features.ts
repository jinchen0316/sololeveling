// What each build of the site offers.
//
// npm run build        → the desktop version: everything, served by dashboard.py.
// npm run build:pages  → the web version for GitHub Pages: no server, records stay in the visitor's browser.
//
// Paused in the web version (their source files are all still here): writing desk, newsletters, knowledge base,
// cards, wiki, NotebookLM, documents, library, languages, market, garage, cellar, shadows, chat, round table,
// world map, change history, phone connection.
// To bring one back: give it a browser implementation in src/static/api.ts, add its page to PAGES_VIEWS
// below, and render it in src/AppPages.tsx.

export const STATIC = import.meta.env.MODE === "pages"

const PAGES_VIEWS = ["today", "vit", "skills", "shop", "showroom", "gates"]

export const viewEnabled = (view: string) => !STATIC || PAGES_VIEWS.includes(view)
export const MAP_ENABLED = !STATIC
