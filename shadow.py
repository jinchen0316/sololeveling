"""影子 SHADOW: the user's AI agent squad. First draft — names, roles, and numbers are meant to be tuned.

The user gives any task to the commander (黑曜, Claude in "army" mode). The commander follows
AI/影子/軍團規則.md: reads the roster, plans, recruits a new member when nobody fits, dispatches
sub-agents, checks their work, writes their lessons back ("training"), and files a report.

Members are notes in AI/影子/成員/<code>.md (role, required skills, quality bar, ## 經驗).
Member EXP: 40 per mission report they took part in + 10 per lesson in their ## 經驗.
Commander EXP: dashboard missions it ran + background work (summaries, Wiki ingests, …).
Gemini stays as an outside ally for second opinions and council debates.
"""

import json
from datetime import datetime
from pathlib import Path

import re

import frontmatter

import agents
import levelup
import server as vault

DATA = Path(__file__).parent / "data"
FILE = DATA / "shadow.json"

ROSTER = [  # the two engines: the commander, and an outside ally
    {"id": "claude", "name": "黑曜", "cls": "統帥", "role": "接下你的任務，拆解後派給軍團成員，驗收品質並回報",
     "skills": ["拆解任務", "派工", "驗收", "招募新成員"]},
    {"id": "gemini", "name": "白狼", "cls": "外援", "role": "另一個 AI（Gemini）：第二意見、圓桌辯論",
     "skills": ["第二意見", "辯論"]},
]
SQUAD = "AI/影子"
MEMBERS_DIR = f"{SQUAD}/成員"
REPORTS_DIR = f"{SQUAD}/任務報告"
COMMAND_PROMPT = ("你是影子軍團的統帥「{commander}」。開始前先用 read_note 讀 AI/影子/軍團規則.md，嚴格照它的流程："
                  "讀名冊 → 擬作戰計畫 → 沒有合適成員就招募 → 用 Agent 工具派工（能平行就平行）→ 驗收（不合格退回重做）"
                  "→ 把成員的經驗寫回成員檔 → 歸檔任務報告 → 回覆我。\n\n任務：{task}")


def members() -> list[dict]:
    folder = vault.VAULT / MEMBERS_DIR
    reports = []
    rdir = vault.VAULT / REPORTS_DIR
    for p in sorted(rdir.glob("*.md")) if rdir.exists() else []:
        try:
            fm = frontmatter.load(p)
            meta = dict(fm.metadata)
            if fm.content.lstrip().startswith("---"):  # create_note wraps the agent's own frontmatter; read the inner block too
                meta.update(frontmatter.loads(fm.content.lstrip()).metadata)
        except Exception:  # noqa: BLE001
            continue
        reports.append({"title": p.stem, "path": f"{REPORTS_DIR}/{p.name}", "members": [str(m) for m in meta.get("members") or []],
                        "status": meta.get("status", ""), "date": p.stem[:10]})
    out = []
    for p in sorted(folder.glob("*.md")) if folder.exists() else []:
        try:
            fm = frontmatter.load(p)
        except Exception:  # noqa: BLE001
            continue
        code = p.stem
        body = fm.content
        lessons = body.split("## 經驗", 1)[1] if "## 經驗" in body else ""
        n_lessons = len(re.findall(r"^\s*-\s+\S", lessons, re.M))
        missions = [r for r in reports if code in r["members"] or str(fm.get("name")) in r["members"]]
        xp = len(missions) * 40 + n_lessons * 10
        level = levelup.level_of(xp)
        skills = [str(s) for s in fm.get("skills") or []]
        out.append({
            "id": code, "name": str(fm.get("name") or code), "cls": str(fm.get("cls") or ""), "role": str(fm.get("description") or ""),
            "skills": [s.removeprefix("skill:").split("/")[-2] if s.endswith("SKILL.md") else s.removeprefix("skill:").split("/")[-1].removesuffix(".md")
                       for s in skills],
            "level": level, "rank": levelup.rank_of(level), "xp": xp,
            "level_floor": levelup.xp_for(level), "level_next": levelup.xp_for(level + 1),
            "missions": len(missions), "lessons": n_lessons, "note": f"{MEMBERS_DIR}/{p.name}",
            "recent_lessons": [l.strip()[2:] for l in lessons.strip().splitlines() if l.strip().startswith("- ")][-3:],
        })
    return out, reports

MISSIONS = [  # rank, title, what it does, reward, best shadow, prompt, readonly, google
    {"id": "inbox", "rank": "E", "title": "清掃 Inbox", "desc": "把 00-Inbox 的筆記分類、補 frontmatter、建立連結",
     "reward": 30, "shadow": "claude", "readonly": False, "google": False,
     "prompt": "整理 00-Inbox：逐篇判斷該放哪個資料夾（用 move_note），補齊 frontmatter，並為每篇找 2–3 篇相關筆記互相連結。完成後列出你做了什麼。"},
    {"id": "health", "rank": "E", "title": "巡邏知識庫", "desc": "檢查斷掉的連結與孤立筆記並修好",
     "reward": 30, "shadow": "claude", "readonly": False, "google": False,
     "prompt": "用 vault_health 檢查知識庫，修好斷掉的連結；為孤立筆記找出相關筆記並加上連結。不要動 AI/ 以外的筆記內容，只加連結。完成後列出修了什麼。"},
    {"id": "digest", "rank": "D", "title": "情報彙整", "desc": "整理本週電子報的重點與共通主題",
     "reward": 50, "shadow": "claude", "readonly": True, "google": True,
     "prompt": "讀取我這週訂閱的電子報（只看我選擇的寄件者），整理成：本週 5 個最重要的觀點、彼此呼應或矛盾的地方、我可以追的問題。不要修改任何東西。"},
    {"id": "review", "rank": "C", "title": "週報", "desc": "回顧這一週寫了什麼、讀了什麼、哪裡有進展",
     "reward": 80, "shadow": "claude", "readonly": True, "google": False,
     "prompt": "回顧我這一週：讀 Daily/ 本週的每日筆記與我這週新增或修改的筆記（不含 AI/），整理成一份週報：做了什麼、想法有什麼變化、八項屬性哪些有進步哪些停滯、下週建議專注的 3 件事。不要修改任何檔案。"},
    {"id": "scout", "rank": "C", "title": "偵查任務", "desc": "針對一個主題做研究，帶回重點與來源",
     "reward": 80, "shadow": "gemini", "readonly": True, "google": False,
     "prompt": "幫我研究這個主題：{主題}。整理出：核心概念、目前主流觀點與爭議、3–5 個值得讀的來源（附連結），以及和我知識庫裡哪些筆記有關。"},
    {"id": "synthesis", "rank": "B", "title": "跨源綜合", "desc": "找出多個來源談同一件事的地方，整理成一頁",
     "reward": 120, "shadow": "claude", "readonly": False, "google": False,
     "prompt": "照 CLAUDE.md 的 Wiki 規則：從 AI/來源摘要/ 找出至少三篇談同一個主題的摘要（自己挑一個最有價值的主題），比較它們的說法：哪裡一致、哪裡矛盾、各自的證據。寫成 AI/Wiki/筆記/ 的一頁，更新 index 與 log。"},
    {"id": "council", "rank": "A", "title": "影子軍議", "desc": "讓兩個影子針對一個問題辯論，再整理結論",
     "reward": 200, "shadow": "gemini", "readonly": True, "google": False, "route": "discuss",
     "prompt": ""},
]


def _load() -> dict:
    try:
        return json.loads(FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {"names": {}}


def rename(sid: str, name: str) -> dict:
    member = vault.VAULT / MEMBERS_DIR / f"{sid}.md"
    if member.exists() and name.strip():
        post = frontmatter.load(member)
        old = str(post.get("name") or sid)
        post["name"] = name.strip()[:16]
        post.content = post.content.replace(f"# {old}（", f"# {post['name']}（", 1)
        member.write_text(frontmatter.dumps(post) + "\n", encoding="utf-8")
        return {"ok": True}
    if sid not in {r["id"] for r in ROSTER}:
        raise ValueError("沒有這個影子")
    d = _load()
    d.setdefault("names", {})[sid] = name.strip()[:16] or next(r["name"] for r in ROSTER if r["id"] == sid)
    DATA.mkdir(exist_ok=True)
    FILE.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    return d


def _json(name: str, empty):
    try:
        return json.loads((DATA / name).read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return empty


def view() -> dict:
    names = _load().get("names", {})
    runs = _json("runs.json", [])
    # Background work. All of it is done by Claude today.
    background = {
        "claude": [
            ("來源摘要", sum(len(v) for v in _json("substack.json", {}).values()), 2),
            ("硬知識整理", len(_json("hardknow.json", {}).get("items", [])), 3),
            ("概念解說", sum(1 for v in _json("concepts.json", {}).values() if v.get("one_line")), 5),
            ("編進 Wiki", len(_json("wiki.json", {}).get("ingested", {})), 30),
            ("日更文章摘要", len(_json("doc_sources.json", {}).get("items", [])), 2),
        ],
        "gemini": [],
    }
    shadows = []
    for r in ROSTER:
        mine = [x for x in runs if (x.get("agent") or "claude") == r["id"]]
        done = sum(1 for x in mine if x.get("status") == "done")
        failed = sum(1 for x in mine if x.get("status") == "error")
        work = [{"label": l, "count": n, "xp": n * w} for l, n, w in background[r["id"]] if n]
        xp = done * 20 + failed * 3 + sum(w["xp"] for w in work)
        level = levelup.level_of(xp)
        info = agents.AGENTS.get(r["id"], {})
        last = max(mine, key=lambda x: x.get("started") or "", default=None)
        shadows.append({
            **r, "name": names.get(r["id"]) or r["name"], "engine": info.get("label", r["id"]),
            "level": level, "rank": levelup.rank_of(level), "xp": xp,
            "level_floor": levelup.xp_for(level), "level_next": levelup.xp_for(level + 1),
            "missions": done, "failed": failed, "work": work,
            "success": round(done / (done + failed) * 100) if done + failed else None,
            "last": {"prompt": last["prompt"][:80], "at": last.get("started"), "status": last.get("status")} if last else None,
        })
    log = sorted(runs, key=lambda x: x.get("started") or "", reverse=True)[:10]
    squad, reports = members()
    return {
        "shadows": shadows, "missions": MISSIONS, "members": squad,
        "reports": sorted(reports, key=lambda r: r["title"], reverse=True)[:12],
        "command_prompt": COMMAND_PROMPT.replace("{commander}", shadows[0]["name"]),
        "log": [{"agent": x.get("agent") or "claude", "prompt": x["prompt"][:90], "status": x.get("status"),
                 "at": x.get("started"), "thread": x.get("thread") or x.get("session_id")} for x in log],
        "total_xp": sum(s["xp"] for s in shadows), "updated": datetime.now().isoformat(timespec="seconds"),
    }
