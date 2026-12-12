import DOMPurify from "dompurify"
import katex from "katex"
import "katex/dist/katex.min.css"
import { marked } from "marked"

marked.setOptions({ gfm: true, breaks: true })

// Pull $...$ / $$...$$ out before marked sees them (it would eat the backslashes), render with
// KaTeX, and put the result back after sanitising. Inline math must not start or end with a space,
// so prices like "$100 and $200" stay text.
function withMath(text: string, render: (s: string) => string): string {
  const chunks: string[] = []
  const put = (tex: string, displayMode: boolean) => {
    chunks.push(katex.renderToString(tex, { displayMode, throwOnError: false, output: "html" }))
    return `KXPH${chunks.length - 1}KXPH`
  }
  const src = text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t: string) => put(t, true))
    .replace(/(?<![\\$\w])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?![\w$])/g, (_, t: string) => put(t, false))
  return render(src).replace(/KXPH(\d+)KXPH/g, (_, i: string) => chunks[Number(i)] ?? "")
}

/** Obsidian [[links]] become clickable spans the page can catch with a delegated handler. */
function wikiLinks(text: string): string {
  return text.replace(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g, (_, name: string) => {
    const n = name.trim().replace(/"/g, "&quot;")
    return `<a href="#" data-concept="${n}">${n}</a>`
  })
}

export function renderMarkdown(text: string, opts: { math?: boolean; links?: boolean } = {}): string {
  const md = (s: string) => DOMPurify.sanitize(marked.parse(opts.links ? wikiLinks(s) : s, { async: false }))
  return opts.math ? withMath(text, md) : md(text)
}

/** One line of text with inline math (no paragraphs). */
export function renderInline(text: string): string {
  return withMath(text, (s) => DOMPurify.sanitize(marked.parseInline(s, { async: false })))
}
