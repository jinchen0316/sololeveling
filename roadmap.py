"""系統改進清單: what to improve next in Vault Agent, kept as a checklist note in the vault.

Format (editable in Obsidian):
  ## 分組標題
  - [ ] **標題** — 說明
"""

import re
from datetime import date

import server as vault

NOTE = "10-Projects/Vault Agent 改進清單.md"

SEED = f"""---
type: project
tags: [vault-agent]
status: active
created: {date.today().isoformat()}
---

# Vault Agent 改進清單

方向：高品質的第二大腦——收集 → 消化成自己的想法 → 連結 → 產出。
勾選代表完成；可以直接在這裡新增、刪除或改寫。

## 消化與連結
- [ ] **電子報 → 原子筆記** — 從一期電子報抽出 3–5 個獨立論點，由我用自己的話改寫後各存成一篇小筆記，附出處並連結舊筆記
- [ ] **跨來源綜合** — 自動發現多份電子報談同一件事（例如 CoreWeave），整理誰怎麼說、哪裡一致、哪裡矛盾
- [ ] **主題總覽頁** — 為長期關注的主題（AI 基建、投資、職涯）各維護一頁，每週補進新觀點，留下我看法的演變
- [ ] **語意搜尋與連結建議** — 本機向量索引；寫筆記時自動浮現相關或相反的舊筆記

## 產出
- [ ] **寫作工作台** — 挑筆記 → AI 排大綱 → 我來寫 → 圓桌討論當編輯挑毛病
- [ ] **每週回顧** — 這週讀了什麼、新增了哪些想法、哪些主題有進展

## 穩定性
- [ ] **開機自動啟動 dashboard** — 不用每次手動執行 start-dashboard.ps1
- [ ] **Google 授權過期提醒** — 日曆、雲端硬碟授權失效時，在頁面上明確提示
- [ ] **NotebookLM 失敗時的替代方案** — 非官方介面壞掉時，至少能匯出筆記讓我手動上傳
"""

_ITEM = re.compile(r"^(\s*)- \[( |x|X)\] (.+)$")


def ensure() -> None:
    p = vault.VAULT / NOTE
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(SEED, encoding="utf-8")


def load() -> dict:
    ensure()
    lines = (vault.VAULT / NOTE).read_text(encoding="utf-8").split("\n")
    groups: list[dict] = []
    for i, line in enumerate(lines):
        if line.startswith("## "):
            groups.append({"title": line[3:].strip(), "items": []})
            continue
        m = _ITEM.match(line)
        if not m:
            continue
        text = m.group(3).strip()
        t = re.match(r"\*\*(.+?)\*\*\s*(?:[—–-]+\s*)?(.*)", text)
        title, desc = (t.group(1), t.group(2)) if t else (text, "")
        if not groups:
            groups.append({"title": "其他", "items": []})
        groups[-1]["items"].append({"line": i, "raw": line, "done": m.group(2).lower() == "x",
                                    "title": title.strip(), "description": desc.strip()})
    total = sum(len(g["items"]) for g in groups)
    done = sum(it["done"] for g in groups for it in g["items"])
    return {"note": NOTE, "groups": [g for g in groups if g["items"]], "total": total, "done": done}


def toggle(line: int, raw: str) -> dict:
    p = vault.VAULT / NOTE
    lines = p.read_text(encoding="utf-8").split("\n")
    if line >= len(lines) or lines[line] != raw:
        raise ValueError("清單剛被修改過，請重新整理")
    m = _ITEM.match(raw)
    if not m:
        raise ValueError("這一行不是待辦項目")
    mark = " " if m.group(2).lower() == "x" else "x"
    lines[line] = f"{m.group(1)}- [{mark}] {m.group(3)}"
    p.write_text("\n".join(lines), encoding="utf-8")
    return load()


def suggest_prompt() -> str:
    return (f"讀取筆記「{NOTE}」（Vault Agent 這個個人第二大腦系統的改進清單），也看一下 vault_health 與最近新增的筆記，"
            "了解我實際怎麼使用。然後提出 3 個清單上還沒有、最值得做的改進，方向以「高品質的內容與產出」為主。"
            "用 append_to_note 加到該筆記最後，放在「## AI 建議（YYYY-MM-DD）」標題下（用今天日期），"
            "格式每行：- [ ] **標題** — 一句話說明為什麼值得做。最後用三句話向我說明你的理由。")
