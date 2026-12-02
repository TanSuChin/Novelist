---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src/components/DecoyApp.tsx","frontend/src/components/ProtectedApp.tsx","frontend/src/components/AuthView.tsx","frontend/src/components/UnderstandingAbuseView.tsx"]
---

# Surface Brief: Novelist Frontend

- **Scope & Mode:** `frontend/src` (Operate mode for Protected Space & Auth; Read/Operate for Decoy Novel Reader)
- **Audience & Scene:** Victims of domestic/relationship/psychological abuse in Malaysia (all genders), often using a phone one-handed in a shared or tense environment.
- **Core Constraints:** Keep novel-reader decoy with zero safety icons; preserve disguised password-change unlock inside Account Settings; keep explicit Silent Mode / Siren Mode confirmation, Quick Exit to decoy, all verified Malaysian helplines, and existing backend API contracts (`api.ts`).

## Direction contract

- **THESIS:** Replace the generic lavender SaaS admin dashboard and 9-tab horizontal scroll with a calm, folded-paper **Post-Office Aerogramme** workspace that puts 1-tap incident/voice logging, Talian Kasih `15999`, and an edge-locked `Quick Exit` within thumb reach while keeping the decoy surface unmistakably literary and unremarkable.
- **OWN-WORLD:** Pale sky-slate ground (`#f3f6fa`), crisp folded-paper white surfaces (`#ffffff`) with hairline slate-blue borders (`#dbe4f0`), deep cobalt-navy primary (`#1d4ed8` / `#1e3a8a`), eucalyptus-teal for verified helplines (`#0f766e`), and airmail coral-rose (`#be123c`) reserved strictly for Quick Exit, Siren Mode, and physical-indicator badges. Decoy reader pairs warm paper-white (`#faf9f6`) with ink-navy (`#1e3a8a`) and muted slate. Typography uses `Public Sans` (UI) and `Source Serif 4` (novel excerpts).
- **STORY:** A user signs into an ordinary novel reader, unlocks their private space through Account Settings, immediately feels steadied by clear hierarchy, can log an incident or start Silent/Siren voice capture or call `15999` in one tap, and can exit back to the decoy reader instantaneously.
- **FIRST VIEWPORT:** Mobile-first (`390x844`) and responsive desktop shell: sticky top bar with brand (`Novelist · Protected`) and `Quick Exit` pill; primary **Private Dispatch** card with large heading and 2 primary actions (`Log Incident`, `Voice Note`); **Talian Kasih 15999** helpline strip; single-baseline **Recent Entries** timeline; and a 4-tab bottom thumb navigation (`Home`, `Records`, `Support`, `Safety`) collapsing to a clean left rail on `md:` viewports.
- **FORM:** Post-Office Aerogramme & Air-Mail Stationery, candidate 6 of 7; `seed:2f748d22032db1cc`.
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
