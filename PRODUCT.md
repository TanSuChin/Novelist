# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Victims of domestic violence, relationship abuse, family violence, and psychological/emotional abuse in Malaysia and generally, across all genders (women and men).
- **Situation & job:** Users who may be afraid, emotionally manipulated, isolated, or financially/socially dependent on their abusers, needing a discreet way to document incidents, preserve evidence, and access verified support resources without alerting someone nearby.

## Product Purpose

Novelist provides a discreet abuse documentation, AI-assisted indicator detection, and victim-support platform disguised on the surface as a conventional novel-reading application. Success means victims can safely log in, navigate a realistic reading interface, unlock their protected space via a user-configured secret access password, document psychological and physical abuse, and connect with verified Malaysian support services.

## Positioning

Unlike overt safety or reporting apps that expose their purpose on the home screen or in notifications, Novelist presents a full-featured novel-reading decoy (`Novelist`) with a hidden password-change trigger in Account Settings, separating private psychological documentation from optional official reporting.

## Operating Context

- **Decoy-first entry:** Login always lands on the novel-reading interface; protected features are accessed only via the disguised password-change form.
- **Explicit safety sessions:** Audio capture and AI analysis occur only during user-activated Silent Mode or Siren Mode sessions—never hidden always-on recording, and never bypassing OS privacy indicators.
- **Siren safeguard:** Siren Mode requires explicit user confirmation and is never auto-triggered by AI classification alone.
- **Quick Exit:** Returns immediately to the decoy reading view (with clear disclosure that browser history is not erased).

## Capabilities and Constraints

- **Implemented:** User registration & login (PBKDF2-HMAC-SHA256 + signed tokens), decoy novel-reading app (10 showcase novels), secret access unlock, protected 9-section dashboard, incident & audio recording CRUD, Three-Indicator Detection Rule (`analyze_audio_and_text` prototype heuristic), `ilmu-asr-v4.2` adapter with `MockTranscriptionService` fallback, simulated reporting (`submitted_demo`) and trusted-contact alerts (`simulated_sent`), verified Malaysian helplines, supportive messages, and Malaysia/Global abuse statistics.
- **External dependencies (mocked when unconfigured):** `ILMU_API_KEY` for live `ilmu-asr-v4.2` speech-to-text; Twilio credentials for live SMS/call alerts; official authority reporting APIs.
- **Target evolution:** Currently implemented as a mobile-first responsive web app; native mobile app packaging is an open future direction.

## Brand Commitments

- **Name:** Novelist
- **Voice:** Calm, supportive, non-judgmental, gender-inclusive, and never victim-blaming. On the decoy surface, neutral and literary.

## Evidence on Hand

- Verified Malaysian helplines: Talian Kasih (`15999`), PDRM (`999`), WAO (`+603-3000 8858` / TINA `+6018-988 8058`), Befrienders Malaysia (`+603-7627 2929`), MOH HEAL (`15555`), LPPKN/KPWKM (`15999`).
- Verified statistics: PDRM/DOSM/KPWKM Malaysia domestic violence trends (2023–Aug 2026) and WHO global IPV prevalence data, with explicit documentation of male victimization data limitations.
- Synthetic demo scenarios A, B, C, and D clearly labeled as simulated.

## Product Principles

1. **Victim safety over feature completeness:** Never expose sensitive notifications, never auto-trigger sirens, and never fabricate authority submissions.
2. **Gender-inclusive support:** Treat all victims equally without assuming abuse only affects women.
3. **Discreet by default:** Keep the decoy surface authentic and neutral; never leak secret-access hints on failed attempts.
4. **Honest boundaries:** Clearly label prototype heuristics, simulated demo states, and Quick Exit limitations.

## Accessibility & Inclusion

- Mobile-first responsive layout prioritizing phone usage.
- Inclusive, non-blaming language across all supportive messages, statistics, and reporting flows.
