---
name: "Tibia HuntLab Design System"
description: "Tactical gaming analytics design system for Tibia HuntLab, featuring Obsidian Gold dark-first clarity, tabular-nums precision, and multi-theme support."
---

## Overview

Tibia HuntLab is a tactical decision and hunt-efficiency platform for Tibia and alternative server (RubinOT) players. The interface is **Tactical & Precision-First**: dark obsidian surfaces reduce eye strain during long theorycrafting sessions, while high-contrast gold accents (`#D4A24C`) and crisp tabular numerals (`tabular-nums`) make DPS, GP/Mana, and cooldown trade-offs scannable in milliseconds.

- **Brand Personality:** Analytical, crisp, authoritative, zero-clutter.
- **Target Audience:** Tibia and RubinOT players on mobile (390px) mid-hunt and desktop (1440px) planning rotations.
- **Design Style:** Modern Gaming Analytics SaaS with progressive disclosure, tonal surface layering, and subtle hairline dividers instead of noisy badges.

## Colors

Obsidian Gold is the default dark experience (`#0C0E14` canvas, `#131620` cards, `#D4A24C` gold accent). Clean Daylight provides a crisp light mode (`#F6F7F9` canvas, `#FFFFFF` cards, `#111827` ink). Midnight Slate (`#0F172A` / `#38BDF8`) and AMOLED Black (`#000000` / `#1F2430`) are included as selectable appearance presets in the header switcher.

- **Primary:** Gold (`#D4A24C` in dark mode, `#8A6114` in light mode for WCAG AA contrast) for primary CTAs, active navigation indicators, and key efficiency highlights.
- **Surface Hierarchy:** Deep obsidian (`#0C0E14` -> `#131620` -> `#1A1E2B`) separates data blocks without heavy borders.
- **Semantic Status:** Used strictly for elemental weaknesses/resistances, cooldown conflict alerts, and profit/loss indicators.

```yaml
colors:
  gold-accent: "#D4A24C"
  slate-bg: "#0F172A"
  slate-card: "#1E293B"
  slate-accent: "#38BDF8"
  amoled-bg: "#000000"
  amoled-border: "#1F2430"
  success: "#22C55E"
  warning: "#F59E0B"
  error: "#EF4444"
  info: "#38BDF8"
  light:
    primary: "#8A6114"
    on-primary: "#FFFFFF"
    primary-container: "#FBEBD0"
    on-primary-container: "#3D2800"
    secondary: "#475569"
    on-secondary: "#FFFFFF"
    secondary-container: "#E2E8F0"
    on-secondary-container: "#1E293B"
    background: "#F6F7F9"
    on-background: "#111827"
    surface: "#F6F7F9"
    surface-container-low: "#FFFFFF"
    surface-container: "#FFFFFF"
    surface-container-high: "#EEF0F4"
    on-surface: "#111827"
    on-surface-variant: "#4B5563"
    outline: "#6B7280"
    outline-variant: "#E5E7EB"
    error: "#DC2626"
    on-error: "#FFFFFF"
  dark:
    primary: "#D4A24C"
    on-primary: "#1C1302"
    primary-container: "#3A2B10"
    on-primary-container: "#F7D794"
    secondary: "#94A3B8"
    on-secondary: "#0F172A"
    secondary-container: "#1E293B"
    on-secondary-container: "#CBD5E1"
    background: "#0C0E14"
    on-background: "#F1F3F9"
    surface: "#0C0E14"
    surface-container-low: "#10131B"
    surface-container: "#131620"
    surface-container-high: "#1A1E2B"
    on-surface: "#F1F3F9"
    on-surface-variant: "#9CA3AF"
    outline: "#6B7280"
    outline-variant: "#1F2430"
    error: "#F87171"
    on-error: "#450A0A"
```

## Typography

A technical pairing from Google Fonts: **Schibsted Grotesk** for sharp, authoritative headings; **Commissioner** for clean, legible interface copy and Portuguese diacritics; and **Spline Sans Mono** for formulas, cooldowns, and tabular metrics (`tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Schibsted Grotesk"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 46px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Schibsted Grotesk"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Schibsted Grotesk"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Schibsted Grotesk"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Commissioner"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-metric:
    fontFamily: "Spline Sans Mono"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.25px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-First responsive architecture scaling seamlessly from **390px** (single-column stack, fixed 4-tab bottom navigation bar, touch targets >= 44px, zero horizontal scroll) to **1440px** (fixed collapsible left sidebar + max-width 1280px fluid content grid with generous breathing room). Built on an 8px base grid with a 4px half-step.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Tonal surface layering (`surface` -> `surface-container` -> `surface-container-high`) paired with subtle 1px `outline-variant` hairlines. Avoid heavy drop shadows and avoid glassmorphic blur over dense data tables.

## Shapes

Crisp, technical corners that feel engineered rather than bubbly: `8px` default for buttons and inputs, `12px` for cards and panels, and `9999px` only for compact segmented pills or status dots.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Snappy, tactical feedback (`100ms` state changes, `220ms` panel transitions). When the optional "Fundo de Capa Animado" toggle is active on the Home hub, a subtle, low-opacity arcane gold mist/particle shimmer animates slowly behind the hero without affecting text contrast or layout.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Language:** Exclusively Portuguese (PT-BR) for all interface copy, labels, and tooltips.
- **Tone:** Direct, analytical, and helpful — never marketing fluff.
- **Formatting:** Use middot separators (`·`) instead of stacked colored pills. All GP, Mana, DPS, and cooldown numbers use `tabular-nums`.
- **Action Labels:** Verb-first outcomes ("Simular Rotação", "Comparar Poções", "Ver Fontes").

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
