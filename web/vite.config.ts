import { rmSync } from "node:fs"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

/** The web version's own name: page title and home-screen app manifest. */
function pagesIdentity(): Plugin {
  const name = "升級系統"
  return {
    name: "pages-identity",
    transformIndexHtml: (html) => html.replace("<title>Vault Agent</title>", `<title>${name}</title>`).replace('content="Vault"', `content="${name}"`)
      .replace(/href="[^"]*manifest\.webmanifest"/, 'href="./app.webmanifest"'),
    generateBundle() {
      const icon = (size: number, purpose?: string) => ({ src: `icons/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose })
      this.emitFile({
        type: "asset", fileName: "app.webmanifest",
        source: JSON.stringify({
          name, short_name: name, start_url: "./", scope: "./", display: "standalone", background_color: "#07101f", theme_color: "#07101f",
          lang: "zh-Hant", icons: [icon(192), icon(512), icon(512, "maskable")],
        }),
      })
    },
    // public/ also holds the desktop version's manifest, which this build doesn't use
    closeBundle: () => rmSync(`${import.meta.dirname}/dist-pages/manifest.webmanifest`, { force: true }),
  }
}

// `vite build --mode pages` builds the server-less web version for GitHub Pages (see src/lib/features.ts).
export default defineConfig(({ mode }) => {
  const pages = mode === "pages"
  const src = `${import.meta.dirname}/src`
  return {
    plugins: [react(), tailwindcss(), ...(pages ? [pagesIdentity()] : [])],
    base: pages ? "./" : "/", // relative, so it works under /<repo>/
    resolve: { alias: [...(pages ? [{ find: /^@\/App$/, replacement: `${src}/AppPages.tsx` }] : []), { find: "@", replacement: src }] },
    build: { chunkSizeWarningLimit: 900, outDir: pages ? "dist-pages" : "dist" },
    server: {
      port: 5173,
      // During `npm run dev`, forward API and WebSocket calls to the FastAPI backend.
      proxy: {
        "/api": "http://127.0.0.1:8765",
        "/ws": { target: "ws://127.0.0.1:8765", ws: true },
      },
    },
  }
})
