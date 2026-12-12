---
version: alpha
name: Vault Agent
description: A quiet, document-like control surface for an AI agent that tends an Obsidian vault.
colors:
  canvas: "#FBFBFA"
  surface: "#FFFFFF"
  subtle: "#F4F3F0"
  border: "#EAE8E4"
  border-strong: "#DAD7D0"
  ink: "#1F1E1C"
  ink-muted: "#73716B"
  ink-faint: "#A6A39C"
  primary: "#1F1E1C"
  on-primary: "#FBFBFA"
  positive: "#346538"
  positive-soft: "#EDF3EC"
  negative: "#9F2F2D"
  negative-soft: "#FDEBEC"
  caution: "#956400"
  caution-soft: "#FBF3DB"
  info: "#1F6C9F"
  info-soft: "#E1F3FE"
  dark-canvas: "#191917"
  dark-surface: "#201F1D"
  dark-subtle: "#292825"
  dark-border: "#33322E"
  dark-ink: "#ECEAE5"
  dark-ink-muted: "#9A978F"
typography:
  display:
    fontFamily: "Geist Variable, PingFang TC, Microsoft JhengHei UI, sans-serif"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.02em
  title:
    fontFamily: "Geist Variable, PingFang TC, Microsoft JhengHei UI, sans-serif"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: -0.01em
  body:
    fontFamily: "Geist Variable, PingFang TC, Microsoft JhengHei UI, sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.7
  ui:
    fontFamily: "Geist Variable, PingFang TC, Microsoft JhengHei UI, sans-serif"
    fontSize: 14px
    fontWeight: 450
    lineHeight: 1.45
  meta:
    fontFamily: "Geist Variable, PingFang TC, Microsoft JhengHei UI, sans-serif"
    fontSize: 12.5px
    fontWeight: 450
    lineHeight: 1.4
  mono:
    fontFamily: "Geist Mono Variable, Cascadia Mono, Consolas, monospace"
    fontSize: 12.5px
    fontWeight: 400
    lineHeight: 1.6
    fontFeature: "'tnum'"
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
spacing:
  unit: 4
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
  content-width: 720px
  sidebar-width: 260px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.ui}"
    rounded: "{rounded.sm}"
    height: 32px
    padding: 0 12px
  button-ghost:
    backgroundColor: transparent
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.sm}"
    height: 32px
  button-ghost-hover:
    backgroundColor: "{colors.subtle}"
    textColor: "{colors.ink}"
  composer:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: 12px
  badge:
    typography: "{typography.meta}"
    rounded: 999px
    padding: 1px 8px
  sidebar-item:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.sm}"
    height: 32px
    padding: 0 10px
  sidebar-item-active:
    backgroundColor: "{colors.subtle}"
    textColor: "{colors.ink}"
---

## Overview

Vault Agent is a personal tool used every day, so it should feel like a calm document, not a control room. The
conversation is the product; everything else stays out of the way until needed. Warm monochrome, one ink color for
emphasis, colour reserved for meaning (added / removed / failed / running). Interface copy is Traditional Chinese,
short and literal: say what happened ("修改了 3 個檔案"), never market it.

## Colors

Warm neutrals only — never mix in cool greys. `ink` is the single emphasis colour (primary button, active nav,
focus ring). The four soft/strong pairs are semantic and only appear on badges, diff lines and inline status:
positive = added / done, negative = removed / failed, caution = running / needs attention, info = read-only.
No gradients, no purple, no glows. Dark mode mirrors every token (`dark-*`) and follows the OS unless overridden.

The relationship graph is the one place with categorical colour: the three largest folders take `--series-1..3`
(blue `#2a78d6` / orange `#eb6834` / aqua `#1baf7a`; dark `#3987e5` / `#d95926` / `#199e70`), validated all-pairs
for colour-blind separation in both modes. Every other folder folds into 其他 (`ink-faint`); never add a 4th hue.
Aqua is below 3:1 on the light canvas, so folder names always appear in the legend and node labels.

## Typography

One family (Geist) plus Geist Mono for paths, numbers and diffs; Chinese falls back to the system CJK face so it
renders crisply on Windows. Hierarchy comes from weight and colour, not size: the largest text on screen is the
26px empty-state greeting. No serif anywhere. Numbers use tabular figures.

## Layout

Six places, and only six, in the sidebar: 今天 (the system's improvement list + today's schedule, the landing
page), 對話, 電子報 (latest issues from the chosen senders; source selection folded below), 硬知識 (research-grade
math/physics/chemistry/biology: one-line gist, key points, prerequisite chips that open a concept drawer whose
own prerequisites can be followed down; math renders with KaTeX), 體質 (training body hologram, recovery, nutrition targets and AI food estimates, weight and sleep — all logged as lines in the daily note), 知識庫 (relationship graph + Wiki: Karpathy's LLM
Wiki — ingest one source at a time, ask the wiki, file answers back from chat, lint, and a 接下來學 queue).
Everything else lives inside the place it belongs to and appears only when needed: 圓桌討論 opens from the
composer's "+" menu (part of 對話); NotebookLM opens from a note or the 知識庫 header (part of 知識庫);
變更紀錄 is a small icon in the sidebar footer and is also reached from every change receipt. New features
must find a home in one of these places before they get a control of their own. Status (Google
authorisation, vault health) is shown only when something needs attention.

Three areas: a 260px sidebar (navigation + conversation list), a main column, and nothing else. Chat content is
centred in a 720px column with 24px gutters; the composer floats at the bottom of that same column. Management views
(變更, 知識庫) use the full width with a 2-pane list/detail or an asymmetric grid. Below 768px the sidebar becomes a
drawer and every grid collapses to one column. Spacing is on a 4px grid.

## Elevation & Depth

Flat. Structure comes from 1px `border` lines and `subtle` fills. Exactly two things may cast a shadow, both
ultra-diffuse (`0 1px 2px rgba(31,30,28,.04), 0 8px 24px -12px rgba(31,30,28,.10)`): the composer and floating
menus/dialogs. Nothing else is raised.

## Shapes

6px for controls, 8px for list rows, 12px for panels, 16px for the composer. Pills only for tiny status badges.
Icons are Phosphor, one weight (regular, 16–18px), never inside decorative tiles.

## Components

- **Composer** — the primary surface. Auto-growing textarea, model menu, read-only switch and a "+" quick-action
  menu live inside it. Enter sends, Shift+Enter breaks a line, IME composition never sends. While running the send
  button becomes Stop (Esc also stops).
- **Agent turn** — the agent's prose, preceded by one collapsed activity row ("已使用 4 個工具"). While running, a
  20px thinking orb shows what it is doing (searching / composing / working) with a one-line live label.
- **Change receipt** — appears under a turn that edited the vault: file list with A/M/D markers, "查看差異" and
  "還原". Reverting asks once, then confirms with a toast that offers nothing more to do.
- **Empty states** — always say what this area is for and offer the first action.
- **Loading** — skeleton rows matching the final layout. No spinners except the orb.

## Do's and Don'ts

- Do keep one primary action per view; everything else is ghost.
- Do show keyboard hints with `<kbd>` where a shortcut exists.
- Do respect `prefers-reduced-motion`: fades only, no movement.
- Do use 150ms for hover/press, 240ms `cubic-bezier(0.16,1,0.3,1)` for enter; never bounce or elastic.
- Don't use emoji, Inter, pure black, purple accents, gradients, or nested cards.
- Don't put grey text on a coloured background; soft fills carry their own strong text colour.
- Don't show raw JSON to the user unless they expand a detail.


## World (系統 theme)
The dashboard is packaged as an original game world. Menu groups: 玩家 (狀態, 技能, 商店) · 戰鬥 (傳送門, 影子 — which also
owns 對話/討論 as "comms") · 修練 (體質, 書庫, 情報) · 資料 (資料庫). Rules live in `game.py` (gold, shop, skills, jobs,
gates) and `levelup.py` (eight stats, daily quests). Monsters, job names, and skill names are original; keep it that way.
