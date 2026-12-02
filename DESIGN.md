---
name: Novelist
description: Dual-surface design system pairing an authentic warm-cream novel reader decoy with a calming lavender-and-purple protected support dashboard.
colors:
  decoy-bg: "#faf8f5"
  decoy-primary: "#d97706"
  decoy-primary-hover: "#b45309"
  decoy-text: "#1c1917"
  decoy-muted: "#78716c"
  protected-bg: "#f8f5fc"
  protected-primary: "#9333ea"
  protected-primary-deep: "#7e22ce"
  protected-surface: "#ffffff"
  protected-border: "#f3e8ff"
  protected-text: "#26232b"
  protected-rose: "#e11d48"
  protected-emerald: "#059669"
typography:
  display:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1.2
  headline:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Inter, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  md: "12px"
  lg: "16px"
  full: "9999px"
spacing:
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-decoy-primary:
    backgroundColor: "{colors.decoy-primary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  button-protected-primary:
    backgroundColor: "{colors.protected-primary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "10px 16px"
  card-protected:
    backgroundColor: "{colors.protected-surface}"
    textColor: "{colors.protected-text}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

## Overview

Novelist uses a **dual-surface visual system**:
1. **Decoy Reader Surface:** Warm cream (`#faf8f5`), literary amber (`#d97706`), and stone neutrals designed to look and behave like a conventional modern novel-reading platform.
2. **Protected Safe Space:** Soft lavender (`#f8f5fc`), muted purple (`#9333ea`), warm white cards, and gentle rose/emerald accents designed to feel calm, supportive, and non-alarming.

## Colors

- **Decoy Primary:** `{colors.decoy-primary}` (`#d97706`) on `{colors.decoy-bg}` (`#faf8f5`) with `{colors.decoy-text}` (`#1c1917`).
- **Protected Primary:** `{colors.protected-primary}` (`#9333ea`) and `{colors.protected-primary-deep}` (`#7e22ce`) on `{colors.protected-bg}` (`#f8f5fc`), paired with `{colors.protected-border}` (`#f3e8ff`) borders.
- **Semantic Accents:** `{colors.protected-rose}` (`#e11d48`) reserved strictly for explicit emergency/siren states and physical-indicator badges; `{colors.protected-emerald}` (`#059669`) for safe/trusted contact counts.

## Typography

- **UI & Reading:** `Inter, system-ui, -apple-system, sans-serif` across both surfaces, with `font-serif` used inside the decoy novel excerpt reader modal.
- **Hierarchy:** Bold `1.25rem–1.875rem` headings, `0.875rem` body copy with `1.6` line-height for comfortable reading, and `0.75rem` labels for metadata and badges.

## Layout

- **Mobile-first responsive:** Single-column stacked cards on mobile, expanding to multi-column grids (`grid-cols-2` to `md:grid-cols-5` for novel covers; `md:grid-cols-4` for dashboard metrics).
- **Protected Navigation:** Horizontal scrollable tab bar on mobile, transitioning to a `w-64` left sidebar on `md:` and larger viewports.

## Elevation & Depth

- Subtle `shadow-sm` on cards with `1px` borders (`border-stone-200/80` on Decoy, `border-purple-100` on Protected) rather than heavy drop shadows. Modals use `shadow-xl` over a `bg-black/50` backdrop.

## Shapes

- Consistent rounded geometry: `16px` (`rounded-2xl`) for cards and modals, `12px` (`rounded-xl`) for buttons and inputs, and `9999px` (`rounded-full`) for category pills and status badges.

## Components

- **Novel Cover Cards:** Gradient cover art (`h-40`), rating pill, author/category metadata, and a `h-1.5` reading progress bar.
- **Protected Metric & Incident Cards:** White `rounded-2xl` containers with `border-purple-100`, clear timestamp/confidence metadata, and inline action buttons.
- **Quick Exit:** Compact `bg-rose-50 text-rose-700` button in the sidebar header that immediately returns to the Decoy Reader.

## Do's and Don'ts

- **Do** keep all safety, abuse, and support iconography completely absent from the Decoy Reader surface.
- **Do** use calming lavender, cream, and muted purple tones throughout the Protected dashboard.
- **Don't** use aggressive red warning screens unless an explicit emergency or user-confirmed Siren Mode is active.
- **Don't** add excessive animations that could distract or slow down a user in a high-stress situation.
