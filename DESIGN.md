---
name: Novelist
description: Post-Office Aerogramme dual-surface design system pairing a crisp paper-white literary novel reader decoy with a calm sky-slate and cobalt-navy protected support workspace.
colors:
  protected-bg: "#f3f6fa"
  decoy-bg: "#fafaf8"
  surface-paper: "#ffffff"
  ink-primary: "#0f172a"
  ink-muted: "#475569"
  cobalt-primary: "#1d4ed8"
  cobalt-deep: "#1e3a8a"
  cobalt-tint: "#eff6ff"
  border-slate: "#dbe4f0"
  helpline-teal: "#0f766e"
  helpline-tint: "#f0fdfa"
  alert-rose: "#be123c"
  alert-tint: "#fff1f2"
typography:
  display:
    fontFamily: "Public Sans, system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  headline:
    fontFamily: "Public Sans, system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Public Sans, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Public Sans, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.4
  literary:
    fontFamily: "Source Serif 4, Georgia, serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  md: "12px"
  lg: "16px"
  full: "9999px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-primary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  button-helpline:
    backgroundColor: "{colors.helpline-teal}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
    padding: "8px 16px"
  button-quick-exit:
    backgroundColor: "{colors.alert-tint}"
    textColor: "{colors.alert-rose}"
    rounded: "{rounded.full}"
    padding: "8px 16px"
  card-paper:
    backgroundColor: "{colors.surface-paper}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: Novelist

## Overview

**Creative North Star: "Post-Office Aerogramme"**

Novelist uses a **dual-surface visual system** built for one-handed mobile discretion in shared or tense environments:
1. **Decoy Reader Surface:** Crisp paper-white (`#fafaf8`), ink-navy (`#1e3a8a`), matte cloth-bound book covers, and `Source Serif 4` literary titles and excerpts—indistinguishable from a conventional modern novel-reading platform, with zero safety iconography.
2. **Protected Safe Space:** Pale sky-slate (`#f3f6fa`), folded-paper white cards (`#ffffff`) with hairline slate-blue borders (`#dbe4f0`), cobalt-navy (`#1d4ed8`) for private actions, eucalyptus-teal (`#0f766e`) for verified Malaysian helplines, and coral-rose (`#be123c`) reserved strictly for Quick Exit, Siren Mode, and physical-abuse indicators.

## Colors

- **Protected Ground & Paper:** `{colors.protected-bg}` (`#f3f6fa`) with `{colors.surface-paper}` (`#ffffff`) cards and `{colors.border-slate}` (`#dbe4f0`) full hairline borders.
- **Decoy Ground:** `{colors.decoy-bg}` (`#fafaf8`) paired with `{colors.cobalt-deep}` (`#1e3a8a`) and muted cloth-bound cover swatches.
- **Primary Action:** `{colors.cobalt-primary}` (`#1d4ed8`) hovering to `{colors.cobalt-deep}` (`#1e3a8a`), with `{colors.cobalt-tint}` (`#eff6ff`) secondary fills.
- **Verified Support:** `{colors.helpline-teal}` (`#0f766e`) on `{colors.helpline-tint}` (`#f0fdfa`) for Malaysian helplines (`Talian Kasih 15999`, WAO, Befrienders, MOH HEAL).
- **Emergency & Physical Indicators:** `{colors.alert-rose}` (`#be123c`) on `{colors.alert-tint}` (`#fff1f2`) reserved strictly for Quick Exit, explicit Siren Mode, and physical-abuse badges.

## Typography

- **UI Workhorse:** `Public Sans, system-ui, -apple-system, sans-serif` across navigation, forms, and timeline metadata, with `tabular-nums` on timestamps, counts, and statistics.
- **Literary Voice:** `Source Serif 4, Georgia, serif` for decoy novel titles, reader excerpts, and the protected daily supportive reminder.
- **Accessibility:** Input placeholders use `#475569` at full opacity (`6.99:1` on `#f3f6fa`, `7.58:1` on `#ffffff`, passing WCAG AA).

## Layout

- **Mobile-first one-handed ergonomics:** Sticky topbar with brand and Quick Exit, single-column stacked paper cards, and a sticky bottom thumb bar (`Home`, `Records`, `Support`, `Safety`, and thumb-zone `Exit`).
- **Desktop rail (`md:` and up):** Persistent `w-64` left rail with Quick Exit (`Shift+Esc` shortcut) and 4 primary sections, paired with a centered `max-w-4xl` workspace.

## Elevation & Depth

- Flat folded-paper layering: crisp `1px` full borders (`#dbe4f0` / `#cbd5e1`) over tinted grounds rather than heavy drop shadows. Modals use `shadow-xl` over a semi-transparent ink backdrop.

## Shapes

- Consistent rounded geometry: `16px` (`rounded-2xl`) for primary cards and modals, `12px` (`rounded-xl`) for buttons and inputs, and `9999px` (`rounded-full`) for Quick Exit, `15999` call pills, and category chips.

## Components

- **Private Dispatch Card:** Leads Protected Home with calm heading and two distinct primary actions (`Log Incident` for written journaling; `Voice Note` for Silent/Siren audio capture).
- **2-Step Safety Confirmations:** Inline `Confirm` / `Cancel` controls on destructive deletions, Siren Mode activation, demo official report submission, and simulated trusted-contact alerts.
- **Progressive-Disclosure Simulator:** Prototype scenarios (`A/B/C`) and threshold controls stay collapsed inside a `<details>` drawer so developer terminology stays out of victim-facing journaling.

## Do's and Don'ts

- **Do** keep all safety, abuse, and support iconography completely absent from the Decoy Reader surface and public Sign In screen.
- **Do** use full hairline borders and tinted surfaces; reserve coral-rose strictly for Quick Exit, Siren Mode, and physical indicators.
- **Don't** place eyebrow/kicker labels above headings or one-sided accent stripes on rounded cards.
- **Don't** add distracting animations or auto-trigger Siren Mode without explicit user confirmation.
