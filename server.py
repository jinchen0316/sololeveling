"""Obsidian vault MCP server.

Exposes vault-aware tools (search, backlinks, link health, safe note creation)
to Claude Code. The vault location comes from the VAULT_PATH env var.
"""

import os
import re
from datetime import date
from pathlib import Path

import frontmatter
from mcp.server.mcpserver import MCPServer

VAULT = Path(os.environ.get("VAULT_PATH", ".")).resolve()
# VAULT_READONLY=1 turns every write tool into a refusal (used for read-only agent runs).
READONLY = os.environ.get("VAULT_READONLY") == "1"
READONLY_MSG = "Refused: this session is read-only (唯讀模式), notes cannot be changed."
IGNORED_DIRS = {".obsidian", ".git", ".trash", "node_modules"}
WIKILINK = re.compile(r"\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]")
TAG = re.compile(r"(?<![\w/&])#([\w\-/一-鿿]+)")

mcp = MCPServer("obsidian-vault")


# ---------- helpers ----------

def _all_notes() -> list[Path]:
    notes = []
    for p in VAULT.rglob("*.md"):
        if not any(part in IGNORED_DIRS for part in p.relative_to(VAULT).parts):
            notes.append(p)
    return notes


def _rel(p: Path) -> str:
    return p.relative_to(VAULT).as_posix()


def _safe_path(rel_path: str) -> Path:
    """Resolve a vault-relative path and refuse anything outside the vault."""
    if not rel_path.endswith(".md"):
        rel_path += ".md"
    p = (VAULT / rel_path).resolve()
    if VAULT not in p.parents and p != VAULT:
        raise ValueError(f"Path escapes the vault: {rel_path}")
    return p


def _is_system(p: Path) -> bool:
    """Agent rules and agent-owned files are excluded from health checks."""
    rel = _rel(p)
    return rel in ("CLAUDE.md", "AGENTS.md") or rel.startswith(("_agent/", "_attachments/", "AI/Skills/"))


def _read(p: Path) -> str:
    return p.read_text(encoding="utf-8", errors="replace")


def _links(text: str) -> list[str]:
    return [m.group(1).strip() for m in WIKILINK.finditer(text)]


def _name_index(notes: list[Path]) -> dict[str, Path]:
    """Map lowercase note name and vault path (without .md) to file, like Obsidian."""
    idx = {}
    for p in notes:
        idx.setdefault(p.stem.lower(), p)
        idx[_rel(p)[:-3].lower()] = p
    return idx


def _resolve(target: str, idx: dict[str, Path]) -> Path | None:
    key = target.lower().removesuffix(".md")
    return idx.get(key)


# ---------- tools ----------

@mcp.tool()
def search_notes(query: str, limit: int = 20) -> str:
    """Full-text search across the vault (case-insensitive, works with Chinese).
    Space-separated terms are ANDed. Returns paths ranked by hit count with a snippet."""
    terms = [t.lower() for t in query.split() if t]
    if not terms:
        return "Empty query."
    results = []
    for p in _all_notes():
        text = _read(p)
        low = text.lower()
        name = p.stem.lower()
        if not all(t in low or t in name for t in terms):
            continue
        score = sum(low.count(t) for t in terms) + sum(10 for t in terms if t in name)
        pos = low.find(terms[0])
        start = max(0, pos - 60)
        snippet = text[start:pos + 120].replace("\n", " ").strip() if pos >= 0 else ""
        results.append((score, _rel(p), snippet))
    results.sort(reverse=True)
    if not results:
        return f"No notes match: {query}"
    return "\n".join(f"- {path} (score {s})\n  …{snip}…" for s, path, snip in results[:limit])


@mcp.tool()
def read_note(path: str) -> str:
    """Read a note by vault-relative path or note name. Also returns its
    frontmatter, outgoing links and backlinks."""
    notes = _all_notes()
    idx = _name_index(notes)
    p = _resolve(path, idx) or _safe_path(path)
    if not p.exists():
        return f"Note not found: {path}"
    text = _read(p)
    post = frontmatter.loads(text)
    outgoing = sorted(set(_links(text)))
    stem = p.stem.lower()
    rel_key = _rel(p)[:-3].lower()
    backlinks = sorted(
        _rel(o) for o in notes
        if o != p and any(l.lower() in (stem, rel_key) for l in _links(_read(o)))
    )
    return (
        f"# {_rel(p)}\n\n"
        f"## Frontmatter\n{post.metadata or '(none)'}\n\n"
        f"## Outgoing links\n{', '.join(outgoing) or '(none)'}\n\n"
        f"## Backlinks\n{', '.join(backlinks) or '(none)'}\n\n"
        f"## Content\n{post.content}"
    )


@mcp.tool()
def list_notes(folder: str = "", recursive: bool = True) -> str:
    """List notes in a vault folder ('' = whole vault)."""
    base = (VAULT / folder).resolve()
    if VAULT not in base.parents and base != VAULT:
        return "Folder is outside the vault."
    notes = [p for p in _all_notes() if base == p.parent or (recursive and base in p.parents)]
    return "\n".join(sorted(_rel(p) for p in notes)) or "(empty)"


@mcp.tool()
def create_note(path: str, content: str, tags: list[str] | None = None,
                note_type: str = "note", source: str = "") -> str:
    """Create a new note with standard frontmatter. Refuses to overwrite an
    existing note — edit existing notes with normal file edits instead."""
    if READONLY:
        return READONLY_MSG
    p = _safe_path(path)
    if p.exists():
        return f"Refused: {_rel(p)} already exists."
    post = frontmatter.Post(content)
    post.metadata = {
        "type": note_type,
        "tags": tags or [],
        "status": "draft",
        "created": date.today().isoformat(),
    }
    if source:
        post.metadata["source"] = source
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(frontmatter.dumps(post) + "\n", encoding="utf-8")
    return f"Created {_rel(p)}"


@mcp.tool()
def move_note(path: str, new_path: str) -> str:
    """Move or rename a note inside the vault (e.g. from 00-Inbox to 30-Resources).
    Refuses to overwrite. If the file name changes, [[old name]] links are updated."""
    if READONLY:
        return READONLY_MSG
    src = _safe_path(path)
    dst = _safe_path(new_path)
    if not src.exists():
        return f"Note not found: {path}"
    if dst.exists():
        return f"Refused: {_rel(dst)} already exists."
    dst.parent.mkdir(parents=True, exist_ok=True)
    src.rename(dst)
    updated = []
    if src.stem != dst.stem:
        pattern = re.compile(r"\[\[" + re.escape(src.stem) + r"(?=[\]|#^])")
        for p in _all_notes():
            text = _read(p)
            new_text = pattern.sub("[[" + dst.stem, text)
            if new_text != text:
                p.write_text(new_text, encoding="utf-8")
                updated.append(_rel(p))
    msg = f"Moved {_rel(src)} → {_rel(dst)}"
    return msg + (f"\nUpdated links in: {', '.join(updated)}" if updated else "")


@mcp.tool()
def append_to_note(path: str, content: str) -> str:
    """Append content to the end of an existing note (e.g. a daily note)."""
    if READONLY:
        return READONLY_MSG
    p = _safe_path(path)
    if not p.exists():
        return f"Note not found: {path}"
    with p.open("a", encoding="utf-8") as f:
        f.write("\n" + content.rstrip() + "\n")
    return f"Appended to {_rel(p)}"


@mcp.tool()
def get_graph(path: str, depth: int = 1) -> str:
    """Show the link neighbourhood of a note (both directions) up to `depth` hops."""
    notes = _all_notes()
    idx = _name_index(notes)
    start = _resolve(path, idx)
    if not start:
        return f"Note not found: {path}"
    out_edges: dict[Path, set[Path]] = {}
    for p in notes:
        out_edges[p] = {t for l in _links(_read(p)) if (t := _resolve(l, idx))}
    in_edges: dict[Path, set[Path]] = {p: set() for p in notes}
    for src, targets in out_edges.items():
        for t in targets:
            in_edges[t].add(src)
    seen, frontier, lines = {start}, [start], []
    for d in range(1, max(1, depth) + 1):
        nxt = []
        for n in frontier:
            for t in out_edges[n] | in_edges[n]:
                if t in out_edges[n] and t in in_edges[n]:
                    arrow = "↔"
                else:
                    arrow = "→" if t in out_edges[n] else "←"
                lines.append(f"{'  ' * (d - 1)}{_rel(n)} {arrow} {_rel(t)}")
                if t not in seen:
                    seen.add(t)
                    nxt.append(t)
        frontier = nxt
    return "\n".join(lines) or f"{_rel(start)} has no links."


@mcp.tool()
def vault_health() -> str:
    """Report orphan notes (no links in or out), broken links, and notes missing frontmatter."""
    notes = _all_notes()
    idx = _name_index(notes)
    linked, broken, no_fm = set(), [], []
    has_out = set()
    for p in notes:
        if _is_system(p):
            continue
        text = _read(p)
        if not text.startswith("---"):
            no_fm.append(_rel(p))
        for l in _links(text):
            t = _resolve(l, idx)
            if t:
                linked.add(t)
                has_out.add(p)
            else:
                broken.append(f"{_rel(p)} → [[{l}]]")
    orphans = [_rel(p) for p in notes if p not in linked and p not in has_out
               and not _is_system(p)]
    return (
        f"Total notes: {len(notes)}\n\n"
        f"## Orphans ({len(orphans)})\n" + "\n".join(orphans[:100]) + "\n\n"
        f"## Broken links ({len(broken)})\n" + "\n".join(broken[:100]) + "\n\n"
        f"## Missing frontmatter ({len(no_fm)})\n" + "\n".join(no_fm[:100])
    )


@mcp.tool()
def list_tags() -> str:
    """List all tags (frontmatter + inline #tags) with usage counts."""
    counts: dict[str, int] = {}
    for p in _all_notes():
        text = _read(p)
        tags = set(TAG.findall(frontmatter.loads(text).content))
        fm_tags = frontmatter.loads(text).metadata.get("tags") or []
        if isinstance(fm_tags, str):
            fm_tags = [fm_tags]
        tags.update(str(t) for t in fm_tags)
        for t in tags:
            counts[t] = counts.get(t, 0) + 1
    if not counts:
        return "(no tags)"
    return "\n".join(f"#{t}: {c}" for t, c in sorted(counts.items(), key=lambda x: -x[1]))


if __name__ == "__main__":
    mcp.run()
