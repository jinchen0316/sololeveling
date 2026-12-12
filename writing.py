"""寫作工作台: write the diary and articles from the dashboard, straight into the user's own folders.

- Diary: the text under 「## 日記」 in today's daily note (the 「## 紀錄」 lines stay as they are).
- Articles: notes in the user's folders (30-Resources, 創作, 00-Inbox, 20-Areas, 10-Projects, MOC).
  New ones get standard frontmatter; editing an existing one keeps its frontmatter and replaces the body.
Everything written here is the user's own words, so it counts toward 智力 / 魔力 like writing in Obsidian.
"""

import re
from datetime import date
from pathlib import Path

import frontmatter

import levelup
import server as vault

FOLDERS = ["30-Resources", "卡片盒", "創作", "00-Inbox", "20-Areas", "10-Projects", "MOC"]
DIARY_HEAD = "## 日記"


def _today_path() -> Path:
    return vault.VAULT / levelup.daily_note_path()


def _split_diary(text: str) -> tuple[str, str, str]:
    """(before the diary, the diary text, from the next heading on)."""
    i = text.find(DIARY_HEAD)
    if i < 0:
        return text.rstrip() + "\n\n", "", ""
    start = i + len(DIARY_HEAD)
    m = re.search(r"^## ", text[start:], re.M)
    end = start + m.start() if m else len(text)
    return text[:start], text[start:end].strip("\n"), text[end:]


def diary() -> dict:
    p = _today_path()
    text = p.read_text(encoding="utf-8") if p.exists() else ""
    _, body, _ = _split_diary(text)
    return {"path": levelup.daily_note_path(), "text": body, "date": date.today().isoformat()}


def save_diary(body: str) -> dict:
    rel = levelup.ensure_daily_log()  # creates today's note with 日記 and 紀錄 sections if needed
    p = vault.VAULT / rel
    text = p.read_text(encoding="utf-8")
    before, _, after = _split_diary(text)
    if DIARY_HEAD not in before:
        before = before + DIARY_HEAD
    p.write_text(f"{before}\n{body.strip()}\n\n{after.lstrip()}" if after else f"{before}\n{body.strip()}\n", encoding="utf-8")
    return diary()


def _mine(rel: str) -> bool:
    return any(rel == f or rel.startswith(f + "/") for f in FOLDERS) and rel.endswith(".md") and ".." not in rel


def articles(limit: int = 30) -> list[dict]:
    out = []
    for f in FOLDERS:
        root = vault.VAULT / f
        for p in root.rglob("*.md") if root.exists() else []:
            rel = p.relative_to(vault.VAULT).as_posix()
            if rel == "10-Projects/Vault Agent 改進清單.md":
                continue
            out.append({"path": rel, "title": p.stem, "folder": f, "mtime": p.stat().st_mtime})
    out.sort(key=lambda a: a["mtime"], reverse=True)
    return out[:limit]


def load_article(rel: str) -> dict:
    if not _mine(rel):
        raise ValueError("只能編輯你自己的資料夾裡的筆記")
    post = frontmatter.load(vault.VAULT / rel)
    body = post.content
    title = Path(rel).stem
    m = re.match(r"#\s+(.+)\n+", body)
    if m:
        title, body = m.group(1).strip(), body[m.end():]
    return {"path": rel, "title": title, "folder": rel.split("/")[0], "body": body, "tags": list(post.get("tags") or [])}


def _safe(name: str) -> str:
    return re.sub(r'[\\/:*?"<>|#\[\]^]', " ", name).strip()[:80]


def save_article(title: str, folder: str, body: str, tags: list[str], path: str | None = None) -> dict:
    title = title.strip()
    if not title:
        raise ValueError("請輸入標題")
    if folder not in FOLDERS:
        raise ValueError("請選擇資料夾")
    content = f"# {title}\n\n{body.strip()}\n"
    tags = [t.strip() for t in tags if t.strip()][:10]
    if path:
        if not _mine(path):
            raise ValueError("只能編輯你自己的資料夾裡的筆記")
        p = vault.VAULT / path
        post = frontmatter.load(p)
        post.content = content
        if tags:
            post["tags"] = tags
        p.write_text(frontmatter.dumps(post) + "\n", encoding="utf-8")
        return load_article(path)
    rel = f"{folder}/{_safe(title)}.md"
    if (vault.VAULT / rel).exists():
        raise ValueError("同名的筆記已經存在，換個標題或打開那篇來編輯")
    note_type = "creation" if folder == "創作" else "note"
    vault.create_note(rel, content, tags=tags, note_type=note_type)
    return load_article(rel)


def view() -> dict:
    return {"diary": diary(), "articles": articles(), "folders": FOLDERS}


# ---------- reader (right side of the 工作檯): any note, read-only ----------

READ_SCOPES = {
    "mine": FOLDERS,
    "ai": ["AI/來源摘要", "AI/Wiki", "AI/語言", "AI/影子/產出"],
    "cards": ["卡片盒"],
}


def read_list(q: str = "", scope: str = "all", limit: int = 60) -> list[dict]:
    roots = READ_SCOPES.get(scope) or READ_SCOPES["mine"] + READ_SCOPES["ai"]
    q = q.strip().lower()
    out = []
    for f in roots:
        root = vault.VAULT / f
        for p in root.rglob("*.md") if root.exists() else []:
            rel = p.relative_to(vault.VAULT).as_posix()
            if q and q not in p.stem.lower() and q not in rel.lower():
                continue
            out.append({"path": rel, "title": p.stem, "folder": "/".join(rel.split("/")[:-1]), "mtime": p.stat().st_mtime,
                        "mine": _mine(rel)})
    out.sort(key=lambda a: a["mtime"], reverse=True)
    return out[:limit]


def read_note(rel: str) -> dict:
    p = (vault.VAULT / rel).resolve()
    if vault.VAULT.resolve() not in p.parents or p.suffix != ".md" or not p.exists():
        raise ValueError("找不到這篇筆記")
    post = frontmatter.load(p)
    rel = p.relative_to(vault.VAULT.resolve()).as_posix()
    return {"path": rel, "title": p.stem, "body": post.content, "source": post.get("source"), "mine": _mine(rel)}
