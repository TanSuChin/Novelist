# Novelist

**Discreet abuse documentation, local AI-assisted risk indicator analysis, and Malaysian victim-support platform — disguised as a personal novel-reading app.**

Novelist pairs a realistic literary reader surface (**Decoy Mode**) with an isolated, password-gated documentation and safety workspace (**Protected Space**) across Web (React/Vite PWA), Mobile (Expo/React Native), a FastAPI + SQLite backend, local Speech-to-Text (`faster-whisper`), local LLM reasoning (`qwen3.5:4b` via Ollama), and an optional ESP32 BLE wearable safety band prototype.

---

## Table of Contents

- [A. Project Overview](#a-project-overview)
- [B. Key Features](#b-key-features)
  - [Feature Implementation Status](#feature-implementation-status)
- [C. System Architecture](#c-system-architecture)
- [D. Technology Stack](#d-technology-stack)
- [E. Project Directory Structure](#e-project-directory-structure)
- [How to Install and Start the System](#how-to-install-and-start-the-system)
  - [Step 1: Prerequisites](#step-1-prerequisites)
  - [Step 2: Clone the Repository](#step-2-clone-the-repository)
  - [Step 3: Install Dependencies](#step-3-install-dependencies)
  - [Step 4: Environment Configuration](#step-4-environment-configuration)
  - [Step 5: Database Setup](#step-5-database-setup)
  - [Step 6: AI/ML Model Setup](#step-6-aiml-model-setup)
  - [Step 7: Start the Application](#step-7-start-the-application)
  - [Step 8: First-Time System Usage Tutorial](#step-8-first-time-system-usage-tutorial)
  - [Step 9: Verify the System](#step-9-verify-the-system)
- [Troubleshooting Guide](#troubleshooting-guide)
- [API Documentation](#api-documentation)
- [Security and Privacy](#security-and-privacy)
- [Testing](#testing)
- [Deployment Guide](#deployment-guide)
- [Screenshots and Demonstrations](#screenshots-and-demonstrations)
- [Future Improvements](#future-improvements)
- [Contributors and License](#contributors-and-license)

---

## A. Project Overview

| Attribute | Details |
|---|---|
| **Project Name** | Novelist |
| **Short Description** | A privacy-first, decoy-disguised abuse documentation, speech-to-text, local AI analysis, and Malaysian helpline support system with web, mobile, and wearable BLE integration. |
| **Main Purpose** | Enable victims of psychological, emotional, or physical abuse to safely record evidence, track wellbeing patterns, and reach verified support resources without alerting someone looking over their shoulder or inspecting their device. |
| **Problem Statement** | Conventional safety and incident-reporting apps are overtly identifiable on a phone or browser, putting victims who live with or are monitored by an abuser at heightened risk. Additionally, victims often struggle to separate private emotional documentation from formal reporting or preserve context across English, Bahasa Melayu, and Manglish. |
| **Proposed Solution** | Present an authentic novel-reading interface upon login (`DecoyApp` / `DecoyScreen`) while isolating all sensitive tools behind a secret unlock password disguised inside **Account Settings -> Change Reading Password**. All speech transcription (`faster-whisper`) and transcript evaluation (`qwen3.5:4b` via Ollama) can run locally on the user's backend host without sending private entries to external cloud LLMs. |
| **Target Users** | Victims of domestic violence, relationship abuse, family violence, and psychological/emotional abuse in Malaysia and globally across all genders (women and men). |
| **Key Objectives** | 1. Maintain plausible deniability via a realistic literary decoy interface.<br>2. Capture text and explicit user-triggered voice notes with local STT (`en`, `ms`, `auto`).<br>3. Provide non-judgmental, human-in-the-loop AI analysis (`requires_human_review`) rather than automated accusations.<br>4. Track daily mood/stress via a Safety & Wellbeing Shield and connect users to verified Malaysian helplines.<br>5. Support wearable hardware integration (ESP32 BLE Safety Band) with safe simulation fallback. |

---

## B. Key Features

### Implemented Features

1. **Decoy-First Novel Reader (`DecoyApp` / `DecoyScreen`)**
   - **How it works:** Logging in always lands on a functional novel library featuring 10 showcase books, category filters, search, and a chapter/synopsis reader modal.
   - **Purpose & Benefit:** Protects user privacy if someone glances at the screen or restarts the app; failed secret-unlock attempts return a neutral "Could not update password" message without leaking that a hidden workspace exists.
2. **Secret Access Password Unlock & Quick Exit**
   - **How it works:** Entering the user's configured `secret_access_password` into the Account Settings **Current Password** field calls `POST /api/auth/unlock-protected`, issuing a separate HMAC-SHA256 bearer token with `"protected": true`. Clicking **Quick Exit** returns immediately to the decoy reader and stops any active mobile recording.
   - **Purpose & Benefit:** All protected API endpoints enforce `require_protected_user` (returning HTTP `403` for decoy-only tokens).
3. **Explicit Voice Capture & Speech-to-Text (`expo-audio` / Web + `faster-whisper`)**
   - **How it works:** Users explicitly start/stop voice sessions in **Silent Mode** or **Siren Mode** (Siren Mode requires explicit confirmation and is never auto-triggered). Mobile (`mobile/src/screens/ProtectedTabs.tsx`) captures `.m4a` audio via `expo-audio`, uploads multipart `FormData` via native `XMLHttpRequest` (`apiUpload`), and transcribes on the backend using `faster-whisper` (`vad_filter=True`, language selection for `Auto (EN / BM)`, `English`, or `Bahasa Melayu`).
   - **Purpose & Benefit:** Converts spoken incidents into editable transcripts locally and preserves audio evidence in `backend/audio_storage/`.
4. **Local AI Risk Indicator Analysis (`qwen3.5:4b` via Ollama + Three-Indicator Rule)**
   - **How it works:** `LocalQwenAnalyzer` (`backend/app/local_ai.py`) sends transcripts to a local Ollama instance (`qwen3.5:4b`) with structured JSON prompts supporting English, Bahasa Melayu, and Manglish, distinguishing genuine threats/humiliation/coercion from jokes, quotes, or hypotheticals. Alongside it, `analyze_audio_and_text` (`backend/app/detection.py`) runs a configurable Three-Indicator keyword/acoustic heuristic. If Ollama is offline, `LocalQwenAnalyzer` falls back gracefully to deterministic local rules.
   - **Purpose & Benefit:** Delivers structured, reviewable findings without leaking private transcripts to external cloud LLM APIs.
5. **Incident Timeline, Audio Playback & Official Report Preparation**
   - **How it works:** Private entries (`psychological` / `physical`), indicators, audio recordings (`GET /api/recordings/{id}/audio`), and prepared/submitted demo reports (`POST /api/reports/{incident_id}/submit`) are stored per user in SQLite.
   - **Purpose & Benefit:** Separates private emotional journaling from optional official report preparation.
6. **Safety & Wellbeing Shield & Malaysia AI Support Guide**
   - **How it works:** Users log daily mood (`calm`, `hopeful`, `anxious`, `overwhelmed`, `hurt`), stress (`0–100`), and reflections. Hearts (`0–5`) adjust based on emotional/physical incidents, high stress, and calmer check-ins. Users can also query a compassionate Malaysia AI Support Guide (`POST /api/wellbeing/ai-coach`) and view verified Malaysian helplines (Talian Kasih `15999`, PDRM `999`, WAO `+603-3000 8858`, Befrienders `+603-7627 2929`, MOH HEAL `15555`) and Malaysia/WHO statistics.
   - **Purpose & Benefit:** Supports ongoing emotional wellbeing and quick access to real Malaysian crisis support.
7. **Novelist Safety Band (Website Remote Controller + BLE Wearable + Simulator)**
   - **How it works:** In **Real Device Mode**, the website's 3D Safety Band acts as a real-time remote controller paired to your smartphone via a 6-character / QR pairing code and an authenticated WebSocket (`WS /api/iot/ws`). Pressing **Record** on the website sends `START_PHONE_RECORDING` to the paired mobile app, which activates the phone's own microphone via `expo-audio`, streams status acknowledgements back to the website, and uploads the audio for `faster-whisper` transcription and `qwen3.5:4b` analysis. Physical ESP32 BLE GATT (`hardware/esp32_safety_band/`) and 6 browser/mobile simulator scenarios remain fully supported.
   - **Purpose & Benefit:** Lets you trigger and monitor real smartphone audio capture from the 3D Safety Band interface without using the browser's microphone, while requiring explicit phone pairing, user opt-in (`Allow Website 3D Band to Record via Phone Mic`), and OS microphone permissions.

### Feature Implementation Status

| Feature Area | Status | Notes |
|---|---|---|
| Auth, Decoy Reader, Secret Unlock, Quick Exit | **Implemented** | PBKDF2-HMAC-SHA256 + signed HMAC-SHA256 tokens (`7` days TTL). |
| Incident, Audio, Reports, Contacts, Wellbeing CRUD | **Implemented** | SQLite persistence with per-user ownership isolation. |
| Local Speech-to-Text (`faster-whisper`) | **Implemented** | Runs locally on CPU (`base` `int8`) when `faster-whisper` is installed; falls back to manual/mock text otherwise. |
| Local AI Reasoning (`qwen3.5:4b` via Ollama) | **Implemented** | Automatic rule-based fallback when Ollama is unavailable. |
| Cloud ASR (`ilmu-asr-v4.2`) | **Partially Implemented** | Config hooks (`ILMU_API_KEY`, `ILMU_ASR_ENDPOINT`) exist in `TranscriptionService`; active code path uses `faster-whisper` and falls back to `manual_transcript` or mock output. |
| Trusted Contact SMS/Call Alerts (`Twilio`) | **Partially Implemented** | Works in **Simulation Mode** (`simulated_sent`); real-mode alerts check `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` and fail safely with a notice when unconfigured. |
| Official Authority Submission | **Simulated Demo Only** | `POST /api/reports/{incident_id}/submit` generates a `NOV-YYYY-...` reference with `submitted_demo` status; no external police/agency API integration exists. |
| Physical ESP32 BLE Pairing on Mobile | **Partially Implemented** | Requires an Expo Development Build (`react-native-ble-plx`); Expo Go safely runs in Simulation Mode. |
| Multi-user Cloud DB / End-to-End Encrypted Sync | **Planned** | Currently uses local SQLite (`backend/novelist.db`) and local disk audio storage (`backend/audio_storage/`). |

---

## C. System Architecture

Novelist follows a decoupled client-server architecture:

- **Frontend (Web PWA — `frontend/`):** React 19 + TypeScript + Vite single-page application styled with Tailwind CSS v4, featuring `recharts` analytics, `three`/`@react-three/fiber` 3D Safety Band visualization, and `vite-plugin-pwa` offline shell support. Communicates with the backend via `VITE_API_BASE_URL` (`frontend/src/api.ts`).
- **Mobile App (`mobile/`):** Expo SDK 58 / React Native 0.88 application using `@react-navigation/bottom-tabs`, `expo-secure-store` for token storage, `expo-audio` for microphone recording, `XMLHttpRequest` (`apiUpload`) for native multipart audio uploads, and `react-native-ble-plx` for BLE hardware communication. Communicates with the backend via `EXPO_PUBLIC_API_URL` (`mobile/src/api.ts`, defaulting to `http://10.0.2.2:8000` on Android emulator).
- **Backend (`backend/`):** FastAPI application (`app/main.py`) with modular routers (`app/iot.py`), HMAC-SHA256 token verification (`app/auth.py`), local SQLite storage (`app/database.py`), STT & Three-Indicator heuristics (`app/detection.py`), and local Ollama LLM integration (`app/local_ai.py`).
- **Database (`backend/novelist.db`):** Local SQLite database with 17 tables (`users`, `incidents`, `audio_recordings`, `detection_indicators`, `reports`, `trusted_contacts`, `emergency_notifications`, `supportive_messages`, `saved_messages`, `daily_checkins`, `user_safety_preferences`, `ai_analyses`, `iot_devices`, `iot_device_status`, `iot_events`, `phone_pairings`, `remote_recording_sessions`) and foreign-key cascades enabled.
- **AI/ML & Hardware:** `faster-whisper` transcribes audio files saved to `backend/audio_storage/`; `LocalQwenAnalyzer` queries Ollama (`http://localhost:11434`); the ESP32-C3/S3 Safety Band communicates over BLE GATT (`6e400001-b5a3-f393-e0a9-e50e24dcca9e`) with the mobile app.

```mermaid
flowchart LR
    subgraph Clients
        Web["Web PWA\n(React 19 + Vite + Tailwind)\nVITE_API_BASE_URL"]
        Mobile["Mobile App\n(Expo SDK 58 / React Native)\nEXPO_PUBLIC_API_URL"]
        Band["ESP32 Safety Band\n(BLE GATT Firmware)\nhardware/esp32_safety_band"]
    end

    Tunnel["Optional HTTPS Tunnel\n(Cloudflare Quick/Named Tunnel)"]

    subgraph Backend["FastAPI Backend (Port 8000)"]
        API["REST API & Auth\nmain.py + auth.py + iot.py"]
        STT["TranscriptionService\nfaster-whisper (local) / fallback"]
        Rules["Three-Indicator Heuristic\ndetection.py"]
        AI["LocalQwenAnalyzer\nlocal_ai.py"]
    end

    subgraph LocalStorage["Local Persistence & Runtimes"]
        DB[("SQLite DB\nbackend/novelist.db")]
        Audio[("Audio Files\nbackend/audio_storage/")]
        Ollama["Ollama Runtime (:11434)\nqwen3.5:4b"]
    end

    Band -- "BLE Notify/Write" --> Mobile
    Web -- "HTTPS / JSON" --> Tunnel
    Mobile -- "HTTPS / JSON + Multipart FormData" --> Tunnel
    Tunnel --> API
    Web -. "Local Dev (http://localhost:8000)" .-> API
    Mobile -. "Emulator (http://10.0.2.2:8000)" .-> API
    API --> DB
    API --> Audio
    API --> STT
    STT --> Audio
    API --> Rules
    API --> AI
    AI -- "HTTP POST /api/chat" --> Ollama
```

---

## D. Technology Stack

| Category | Technology | Purpose |
|---|---|---|
| **Web Frontend** | React `19.3`, TypeScript `~7.0`, Vite `8.4`, Tailwind CSS `4.3` | Responsive PWA with Decoy Reader, Protected Dashboard, and Safety Band UI |
| **Web Visualization & Icons** | Recharts `3.11`, Three.js `0.187` (`@react-three/fiber`, `@react-three/drei`), `lucide-react` | Wellbeing/abuse trend charts, 3D Safety Band view, UI icons |
| **Mobile Frontend** | Expo `~58.1`, React Native `0.88.1`, React Navigation `7.x`, TypeScript `~6.0` | Native Android/iOS app with Decoy/Protected tabs and offline incident queueing |
| **Mobile Native APIs** | `expo-audio`, `expo-secure-store`, `react-native-ble-plx`, `react-native-svg` | Microphone capture, encrypted token storage, BLE GATT wearable link, mobile charts |
| **Backend** | Python `3.12+`, FastAPI `>=0.115`, Uvicorn `>=0.30`, Pydantic `>=2.9` | REST API, PBKDF2 auth, IoT event orchestration, file upload handling |
| **Database** | SQLite 3 (`sqlite3` standard library) | Local relational persistence (`backend/novelist.db`) with auto-seeded demo data |
| **AI / ML** | Ollama (`qwen3.5:4b`), `faster-whisper` (`1.2.1` + PyAV) | Local private transcript analysis (EN/BM/Manglish) and local speech-to-text |
| **Hardware / IoT** | Arduino C++ (`ESP32-C3` / `ESP32-S3`), `NimBLE` / BLE GATT, `LSM6DS3` IMU | Wearable tactile Record/SOS buttons, fall detection, haptic/LED alerts |
| **Linting & Testing** | `oxlint` (Web), `tsc` (Web & Mobile), `pytest` + FastAPI `TestClient` (Backend) | Static checks, typechecking, and backend API/AI/STT integration tests |
| **Deployment / Tunnel** | Vercel (`frontend/`), EAS Build (`mobile/eas.json`), Cloudflare Tunnel (`cloudflared`) | Web hosting, native APK/AAB builds, and HTTPS exposure for local backend |

---

## E. Project Directory Structure

```text
Novelist/
├── .env.example                       # Template for backend & frontend environment variables
├── DESIGN.md                          # UI/UX and visual design specification
├── PRODUCT.md                         # Product principles, safety constraints, and scope
├── README.md                          # Root project documentation (this file)
├── backend/
│   ├── requirements.txt               # Core Python dependencies (FastAPI, Uvicorn, Pydantic)
│   ├── novelist.db                    # Auto-created SQLite database (with demo_reader seed)
│   ├── audio_storage/                 # Stored uploaded voice recordings (.m4a, .webm, .wav)
│   ├── app/
│   │   ├── __init__.py
│   │   ├── auth.py                    # PBKDF2-HMAC-SHA256 hashing & HMAC token guards
│   │   ├── database.py                # SQLite schema initialization & demo/helpline seeding
│   │   ├── detection.py               # TranscriptionService (faster-whisper) & Three-Indicator Rule
│   │   ├── iot.py                     # /api/iot/* endpoints for Safety Band devices & events
│   │   ├── local_ai.py                # Ollama qwen3.5:4b client & rule-based fallback
│   │   └── main.py                    # FastAPI app entry point & all protected/auth/wellbeing APIs
│   └── tests/
│       ├── test_iot_and_security.py   # Auth isolation, ownership, SOS/fall lifecycle tests
│       ├── test_local_ai.py           # EN/BM/Manglish AI output & offline fallback tests
│       ├── test_remote_band.py        # Phone pairing, WebSocket remote commands & idempotency tests
│       └── test_stt.py                # Audio upload, empty/silent audio, and Whisper STT tests
├── frontend/                          # React + Vite + Tailwind Web PWA
│   ├── package.json                   # Scripts: dev, build, lint, preview
│   ├── vite.config.ts                 # Vite + Tailwind + VitePWA manifest configuration
│   ├── index.html
│   ├── public/covers/                 # Novel cover artwork for Decoy Reader
│   └── src/
│       ├── api.ts                     # Fetch wrapper reading VITE_API_BASE_URL
│       ├── App.tsx                    # Root router between Auth, Decoy, and Protected views
│       ├── data/                      # Showcase novels & Malaysian helpline/statistics datasets
│       └── components/                # AuthView, DecoyApp, ProtectedApp, SafetyBandView, charts
├── mobile/                            # Expo SDK 58 / React Native Mobile App
│   ├── package.json                   # Scripts: start, android, ios, web
│   ├── app.json                       # Expo config & RECORD_AUDIO / BLE / notification permissions
│   ├── eas.json                       # EAS Build profiles (development, preview, production)
│   ├── App.tsx                        # Root mobile navigator (Auth -> Decoy -> ProtectedTabs)
│   ├── assets/                        # App icons & decoy novel covers
│   └── src/
│       ├── api.ts                     # apiFetch, apiUpload (XHR multipart), SecureStore, offline queue
│       ├── data.ts                    # Mobile novel catalog, helplines, and statistics
│       ├── ble/safetyBandBle.ts       # react-native-ble-plx GATT client with Expo Go safe fallback
│       ├── components/                # SafetyBandTab & MobileCharts
│       └── screens/                   # AuthScreen, DecoyScreen, ProtectedTabs
└── hardware/
    └── esp32_safety_band/
        ├── README.md                  # Hardware BOM, pinout, BLE UUIDs, and flashing guide
        ├── ble_protocol.h             # Shared BLE service/characteristic UUID definitions
        └── esp32_safety_band.ino      # ESP32 Arduino BLE & LSM6DS3 IMU prototype firmware
```

---

## How to Install and Start the System

### Step 1: Prerequisites

Install the following tools before running the project:

| Tool | Required For | Recommended Version | Official Download |
|---|---|---|---|
| **Python** | Backend FastAPI server & `faster-whisper` | `3.11` or `3.12` (verified on `3.12.3`) | [python.org/downloads](https://www.python.org/downloads/) |
| **Node.js & npm** | Web Frontend & Mobile Expo CLI | Node.js `20+` LTS (includes `npm`) | [nodejs.org](https://nodejs.org/) |
| **Git** | Cloning the repository | Latest | [git-scm.com](https://git-scm.com/) |
| **Ollama** | Local AI (`qwen3.5:4b`) analysis & coach | Latest | [ollama.com/download](https://ollama.com/download) |
| **Expo Go** *(optional for mobile)* | Testing mobile app on phone/emulator | SDK `58` compatible | [expo.dev/go](https://expo.dev/go) |
| **Android Studio / Emulator** *(optional)* | Running mobile app on Android emulator | Latest | [developer.android.com/studio](https://developer.android.com/studio) |
| **Cloudflare Tunnel (`cloudflared`)** *(optional)* | Exposing local backend to physical phone / Vercel | Latest | [developers.cloudflare.com](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) |

> **Note:** No external database server (PostgreSQL/MySQL) is required—Novelist uses Python's built-in **SQLite** engine and auto-creates `backend/novelist.db` on startup.

---

### Step 2: Clone the Repository

```bash
git clone https://github.com/TanSuChin/Novelist.git
cd Novelist
```

*(If working from a fork, replace the URL with your fork's Git URL.)*

- `git clone ...` downloads the source code into a local `Novelist` folder.
- `cd Novelist` moves your terminal into the project root directory.

---

### Step 3: Install Dependencies

#### 3A. Backend Dependencies

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- **Windows (PowerShell):**
  ```powershell
  .venv\Scripts\Activate.ps1
  ```
- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  ```

Install core API packages and optional local speech-to-text / test dependencies:

```bash
pip install -r requirements.txt
# Install local Speech-to-Text engine (faster-whisper + PyAV) and test runner:
pip install faster-whisper pytest httpx
```

> **Important:** `backend/requirements.txt` intentionally lists only the minimal web framework packages (`fastapi`, `uvicorn`, `python-multipart`, `pydantic`). Installing `faster-whisper` enables real offline audio transcription; without it, voice uploads fall back to manual notes or mock transcripts.

#### 3B. Web Frontend Dependencies

```bash
cd ../frontend
npm install
```

#### 3C. Mobile App Dependencies (Optional — if running the Expo app)

```bash
cd ../mobile
npm install
```

---

### Step 4: Environment Configuration

Copy `.env.example` from the project root to `.env` (or configure per-folder `.env` files as needed):

```bash
# From project root
cp .env.example .env
```

For the **Web Frontend**, create `frontend/.env` (Vite reads environment files inside `frontend/`):

```env
VITE_API_BASE_URL=http://localhost:8000
```

For the **Mobile App** (optional, required for physical phones or Cloudflare tunnels), create `mobile/.env`:

```env
# Android Emulator uses http://10.0.2.2:8000 by default if omitted.
# For a physical phone on Wi-Fi or Cloudflare Tunnel, set your backend URL here:
EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

#### Environment Variables Reference

| Variable | Where Used | Mandatory? | Default | Purpose |
|---|---|---|---|---|
| `NOVELIST_SECRET_KEY` | Backend (`auth.py`) | Recommended in prod | `novelist-dev-secret-change-in-prod` | HMAC-SHA256 signing secret for session tokens |
| `NOVELIST_DB_PATH` | Backend (`database.py`) | No | `./backend/novelist.db` | Path to SQLite database file |
| `NOVELIST_AUDIO_DIR` | Backend (`database.py`) | No | `./backend/audio_storage` | Directory where recorded audio files are saved |
| `WHISPER_MODEL_SIZE` | Backend (`detection.py`) | No | `base` | `faster-whisper` model size (`tiny`, `base`, `small`, `medium`) |
| `ILMU_API_KEY` | Backend (`detection.py`) | No | *(empty)* | Optional ILMU ASR API key metadata; leave blank for local `faster-whisper` |
| `ILMU_ASR_ENDPOINT` | Backend (`detection.py`) | No | `https://api.ilmu.ai/v1/audio/transcriptions` | ILMU ASR endpoint configuration |
| `ILMU_ASR_MODEL` | Backend (`detection.py`) | No | `ilmu-asr-v4.2` | ILMU ASR model identifier |
| `OLLAMA_BASE_URL` | Backend (`local_ai.py`) | No | `http://localhost:11434` | Local Ollama server URL |
| `OLLAMA_MODEL` | Backend (`local_ai.py`) | No | `qwen3.5:4b` | Ollama model used for abuse analysis & AI coach |
| `OLLAMA_TIMEOUT_SECONDS` | Backend (`local_ai.py`) | No | `45` (`.env.example` suggests `60`) | Request timeout for local LLM inference |
| `TWILIO_ACCOUNT_SID` | Backend (`iot.py`) | No | *(empty)* | Optional Twilio Account SID for Real Mode SMS alerts |
| `TWILIO_AUTH_TOKEN` | Backend (`iot.py`) | No | *(empty)* | Optional Twilio Auth Token |
| `TWILIO_FROM_NUMBER` | Backend (`iot.py`) | No | *(empty)* | Optional Twilio sender phone number |
| `VITE_API_BASE_URL` | Frontend (`api.ts`) | Yes for non-local | `http://localhost:8000` | Backend API base URL baked into Vite build |
| `EXPO_PUBLIC_API_URL` | Mobile (`api.ts`) | Yes on physical device | `http://10.0.2.2:8000` | Backend API base URL baked into Expo bundle |

> **Security Warning:** Never commit `.env` files, real `NOVELIST_SECRET_KEY` values, or Twilio/API credentials to Git.

---

### Step 5: Database Setup

Novelist uses **SQLite**, which requires no separate installation or manual migrations.

1. When the FastAPI backend starts (`@app.on_event("startup")`), `init_db()` in `backend/app/database.py` automatically:
   - Creates `backend/novelist.db` and `backend/audio_storage/`.
   - Creates all 17 relational tables if they do not exist.
   - Seeds 13 supportive messages and a realistic demo account (`demo_reader`) with simulated Scenarios A, B, and D.
2. You can also initialize/verify the database manually without starting the web server:

```bash
cd backend
python -c "from app.database import init_db, DB_PATH; init_db(); print('DB ready at:', DB_PATH)"
```

---

### Step 6: AI/ML Model Setup

Novelist uses two local AI models:

#### 6A. Local LLM (`qwen3.5:4b` via Ollama)

1. Install and start Ollama:
   ```bash
   ollama serve
   ```
   *(On Windows/macOS, launching the Ollama desktop app automatically starts the background server on port `11434`.)*
2. Download the configured model (`qwen3.5:4b`):
   ```bash
   ollama pull qwen3.5:4b
   ```
3. Verify the model is available:
   ```bash
   ollama list
   ```
   *(If Ollama is stopped or the model is not pulled, Novelist will still run using its deterministic rule-based fallback analyzer.)*

#### 6B. Local Speech-to-Text (`faster-whisper`)

- Installed via `pip install faster-whisper` in Step 3A.
- On the first voice transcription request, `faster-whisper` automatically downloads the Hugging Face CTranslate2 `base` model (`int8` on CPU).
- For improved Bahasa Melayu and Manglish accuracy on capable hardware, set `WHISPER_MODEL_SIZE=small` before starting the backend.

---

### Step 7: Start the Application

Start components in the order below using separate terminals.

#### Terminal 1 — Local AI Runtime (if not already running as a service)

```bash
ollama serve
```

#### Terminal 2 — Backend API Server (Start First)

```bash
cd backend
# Activate your venv first if you created one:
# .venv\Scripts\Activate.ps1   (Windows)
# source .venv/bin/activate     (macOS/Linux)
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

**Expected output:**
```text
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     Application startup complete.
```

Backend URL: `http://localhost:8000` (API docs at `http://localhost:8000/docs`).

#### Terminal 3 — Web Frontend (Vite)

```bash
cd frontend
npm run dev
```

**Expected output:**
```text
VITE v8.x.x  ready in xxx ms
➜  Local:   http://localhost:5173/
```

Open **`http://localhost:5173/`** in your browser.

#### Terminal 4 — Mobile App (Optional, Expo)

```bash
cd mobile
npx expo start -c
```

- Press **`a`** to open on a connected Android emulator (`http://10.0.2.2:8000` works automatically).
- Or scan the QR code with **Expo Go** on a physical device (requires `EXPO_PUBLIC_API_URL` set to your PC's LAN IP or Cloudflare Tunnel HTTPS URL; see [Deployment Guide](#deployment-guide)).

#### Stopping Safely

Press `Ctrl + C` in each terminal window to cleanly shut down Expo, Vite, Uvicorn, and Ollama.

---

### Step 8: First-Time System Usage Tutorial

1. **Open the Application:** Navigate to `http://localhost:5173/` (Web) or open the app in Expo Go (Mobile).
2. **Sign In or Register:**
   - Click **Fill Demo Reader (Secret: safeplace)** to auto-fill the seeded demo account (`demo_reader` / `ReaderPassword123!`), or switch to **Create Account** to register your own reader password and separate `secret_access_password`.
   - Click **Sign In**.
3. **Navigate the Decoy Reader:**
   - You land on the **Novelist** literary catalog. You can search novels, filter genres, and open book previews.
4. **Unlock the Protected Space:**
   - Click the user/settings pill in the top-right header (e.g., `Alex Tan (Demo)` / `CHAI`) to open **Account Settings**.
   - Under **Change Reading Password**, enter your secret access password (for the demo user: **`safeplace`**) into **Current Password** and submit **Update Password**.
   - *(Note: Entering any other value intentionally shows a neutral error message to preserve disguise.)*
5. **Explore the Protected Dashboard:**
   - **Home:** View your **Safety & Wellbeing Shield** (`0–5` hearts), log a daily check-in, view abuse frequency charts, or jump directly to Incident Logging / Voice Capture / Safety Band.
   - **Records:** Review saved incidents, search/filter entries, play back or delete audio recordings, and prepare/submit demo reports.
   - **Support:** Access verified Malaysian helplines (Talian Kasih `15999`, PDRM `999`, WAO, Befrienders, MOH HEAL), chat with the **Malaysia AI Support Guide**, save supportive messages, and read Malaysia/WHO abuse insights.
   - **Safety (Monitor & Log / Trusted Contacts):**
     - **Written Incident Log:** Write what happened in English, Bahasa Melayu, or Manglish and click **Save Private Entry** to run `qwen3.5:4b` + Three-Indicator analysis.
     - **Voice Note & Mode:** Choose **Silent Mode** or **Siren Mode**, select speech language (**Auto (EN / BM)**, **English**, or **Bahasa Melayu**), tap **Start Voice Note**, speak, and tap **Stop & Save** to transcribe audio via `faster-whisper` and analyze it.
     - **Trusted Contacts:** Add emergency contacts and mark any abuser-linked contact as excluded from emergency alerts.
   - **Band (Novelist Safety Band):** Run the 6 built-in IoT simulator scenarios (Record toggle, SOS countdown, accidental SOS cancel, IMU fall detection, BLE disconnect, low battery) or pair a physical ESP32 band via an Expo Development Build.
6. **Remote Smart Band Recording (Website 3D Band -> Real Phone Mic):**
   - Switch the Website Safety Band header to **Real Device Mode**.
   - In the **Phone Connection** panel, click **Pair Phone (QR)** to generate a 5-minute QR code and 6-character pairing code.
   - Open Novelist on your phone -> **Band** tab -> **Website 3D Band Remote Control**:
     1. Enable **Allow Website 3D Band to Record via Phone Mic** (grants microphone permission).
     2. Enter the 6-character code (or scan the QR code `novelist://pair?code=...`) and tap **Pair Phone** -> **Approve**.
   - Click **Press Record Button** (or the left button on the 3D band) on the website: the website waits for the phone's `ack(recording)` before turning the 3D LED red and starting the timer.
   - Speak into the phone, then click **Stop Recording** on the website to upload the `.m4a` audio from the phone, transcribe it with `faster-whisper`, and display the transcript + Qwen AI report on both devices.
7. **Quick Exit / Log Out:**
   - Click **Quick Exit** in the header at any time to immediately return to the Decoy Novel Reader (note: Quick Exit stops active mobile recording, though browser history is not erased).
   - To sign out completely, open Account Settings on the Decoy screen and click **Sign Out**.

---

### Step 9: Verify the System

Run these quick checks to verify every layer:

1. **Backend & STT Check:**
   ```bash
   curl http://127.0.0.1:8000/api/health
   # Expected: {"status":"ok","asr_mode":"faster-whisper/local"}
   ```
2. **Local AI (Ollama) Check:**
   ```bash
   curl http://127.0.0.1:8000/api/ai/status
   # Expected: JSON showing ollama_online: true and configured model qwen3.5:4b
   ```
3. **Database Connectivity Check:**
   ```bash
   cd backend
   python -c "from app.database import get_db; c=get_db(); print('Users:', c.execute('SELECT COUNT(*) FROM users').fetchone()[0])"
   ```
4. **Frontend Check:** Open `http://localhost:5173/` and verify the Novelist sign-in/decoy interface loads with zero console errors.
5. **End-to-End Voice-to-Text Check:** Unlock Protected Space (`safeplace`) -> **Safety** -> **Voice Note & Mode** -> record a short sentence -> verify transcript appears and entry is saved under **Records**.

---

## Troubleshooting Guide

| Problem | Possible Cause | Solution |
|---|---|---|
| `ModuleNotFoundError: No module named 'fastapi'` or `'faster_whisper'` | Wrong Python interpreter or venv not activated | Activate `backend/.venv` and run `pip install -r requirements.txt faster-whisper` |
| Port `8000` or `5173` already in use | Previous server process still running | Stop the old process (`Stop-Process` / `kill`) or launch Uvicorn on another port (`--port 8001`) |
| Mobile shows `Network error: unable to reach Novelist server` | `EXPO_PUBLIC_API_URL` points to `10.0.2.2` on a physical phone, or backend is not bound to `0.0.0.0` | Start Uvicorn with `--host 0.0.0.0 --port 8000` and set `EXPO_PUBLIC_API_URL` to your LAN IP or Cloudflare HTTPS URL, then run `npx expo start -c` |
| Mobile upload fails or no transcript appears | Expo Go cache has old bundle or empty/silent recording (<0.35s) | Clear Metro cache (`npx expo start -c`), grant microphone permission, and speak clearly for at least 1–2 seconds |
| `faster-whisper` transcription fails with `Invalid data found` | Corrupted or 0-byte audio upload | Verify `backend/audio_storage/` file size > 0 and test with `python -m pytest tests/test_stt.py -v` |
| Local AI reports fallback mode | Ollama is not running or `qwen3.5:4b` is not pulled | Run `ollama serve` and `ollama pull qwen3.5:4b`, then check `http://localhost:11434/api/tags` |
| `Local AI` times out on slow CPU | `OLLAMA_TIMEOUT_SECONDS` is too low (`45s`) | Increase `OLLAMA_TIMEOUT_SECONDS=90` before starting Uvicorn |
| `Band` tab stays in Simulation Mode on mobile | Expo Go does not bundle `react-native-ble-plx` native code | Build an Expo Development Build (`npx expo prebuild` + `npx expo run:android`) for real BLE hardware |
| `403 Protected space unlock required` | Calling `/api/*` protected routes with a decoy login token | Call `POST /api/auth/unlock-protected` with `secret_access_password` and use the returned token |

---

## API Documentation

All protected endpoints require `Authorization: Bearer <protected_token>` returned by `POST /api/auth/unlock-protected`. Decoy tokens from `/api/auth/login` are rejected with `403 Forbidden` on protected routes.

### Authentication & System Health

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check & active ASR mode (`faster-whisper/local` or `ilmu-asr-v4.2`) |
| `POST` | `/api/auth/register` | Public | Register user with reader password, `secret_access_password`, and optional trusted contact |
| `POST` | `/api/auth/login` | Public | Authenticate user; returns decoy token & redirects to decoy reader |
| `POST` | `/api/auth/unlock-protected` | Decoy/Auth Token | Verifies `candidate_password`; returns `"protected": true` token on match, neutral decoy message on mismatch |

### Incidents, Audio Recordings & Speech-to-Text

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/dashboard/summary` | Protected | Aggregate counts, recent incidents, and daily supportive stats |
| `GET` | `/api/incidents` | Protected | List user's incidents (supports search/type filtering) |
| `POST` | `/api/incidents` | Protected | Create a psychological or physical incident record |
| `PATCH` | `/api/incidents/{incident_id}` | Protected | Update incident fields/status |
| `DELETE` | `/api/incidents/{incident_id}` | Protected | Delete an owned incident |
| `GET` | `/api/recordings` | Protected | List saved audio recordings and transcripts |
| `POST` | `/api/recordings` | Protected | Upload multipart audio (`file`, `title`, `duration`, `notes`, `manual_transcript`, `language`=`auto\|en\|ms`); saves file and transcribes via `faster-whisper` |
| `GET` | `/api/recordings/{recording_id}/audio` | Protected | Stream saved audio file with appropriate MIME type |
| `DELETE` | `/api/recordings/{recording_id}` | Protected | Delete audio file from disk and database |

**Example `POST /api/recordings` Response (`201 Created`):**
```json
{
  "recording_id": 12,
  "transcription": {
    "model": "faster-whisper",
    "language": "en",
    "text": "Please do not hurt me. I need help right now.",
    "is_mock": false,
    "speech_detected": true,
    "status": "ok"
  }
}
```

### AI Analysis, Reports, Wellbeing & Contacts

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/detection/analyze` | Protected | Run Three-Indicator Rule + optional `LocalQwenAnalyzer`; auto-logs qualifying incidents |
| `GET` | `/api/ai/status` | Protected | Check Ollama reachability and `qwen3.5:4b` availability |
| `POST` | `/api/ai/analyze` | Protected | Directly analyze a transcript and context with `LocalQwenAnalyzer` |
| `GET` | `/api/ai/reports` | Protected | Retrieve stored AI analysis reports |
| `GET` / `POST` | `/api/reports`, `/api/reports/{incident_id}/submit` | Protected | View reports or submit a simulated demo report (`submitted_demo`) |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/contacts`, `/api/contacts/{contact_id}` | Protected | Manage trusted contacts and `exclude_abuser_linked` flag |
| `POST` | `/api/contacts/notify-emergency` | Protected | Trigger simulated emergency contact alerts (excluding abuser-linked contacts) |
| `GET` / `POST` | `/api/supportive-messages`, `/api/supportive-messages/{id}/toggle-save` | Protected | Retrieve and bookmark supportive messages |
| `GET` / `POST` / `PATCH` | `/api/wellbeing/status`, `/api/wellbeing/checkin`, `/api/wellbeing/settings` | Protected | Safety & Wellbeing Shield hearts, daily check-ins, and zero-heart auto-alert preference |
| `POST` | `/api/wellbeing/ai-coach` | Protected | Query the local Malaysia AI Support Guide (`qwen3.5:4b` + fallback) |

### Safety Band IoT Endpoints (`/api/iot`)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` / `GET` | `/api/iot/devices/register`, `/api/iot/devices`, `/api/iot/devices/{id}` | Protected | Pair/register and inspect Safety Band devices |
| `PATCH` | `/api/iot/devices/{id}/status` | Protected | Update BLE RSSI, battery, charging, recording/SOS/fall states, or simulation/real mode |
| `POST` / `GET` | `/api/iot/events` | Protected | Log or list device events (`recording_started`, `sos_triggered`, `fall_detected`, etc.) |
| `POST` | `/api/iot/events/{event_id}/confirm` | Protected | Confirm SOS/fall escalation (respects `exclude_abuser_linked` and Twilio config) |
| `POST` | `/api/iot/events/{event_id}/cancel` | Protected | Cancel active SOS or fall countdown before alert dispatch |
| `POST` / `GET` | `/api/iot/devices/{id}/command`, `/api/iot/devices/{id}/commands` | Protected | Queue/push idempotent remote commands (`START_PHONE_RECORDING`, `STOP_PHONE_RECORDING`, `SOS_HOLD_3S`, `FALL_SIMULATE`, etc.) or poll fallback |
| `POST` | `/api/iot/pairing/create` | Protected | Generate a 5-minute 6-char pairing code & QR payload (`novelist://pair?code=...`) |
| `POST` | `/api/iot/pairing/approve` | Protected | Mobile approves pairing and registers phone name, opt-in status, and mic permission |
| `GET` / `POST` | `/api/iot/pairing/status`, `/api/iot/pairing/preferences`, `/api/iot/pairing/revoke` | Protected | Query connection/active session state, sync mobile opt-in/mic permissions, or unpair phone |
| `POST` / `GET` | `/api/iot/remote-recording/{session_id}/ack`, `/api/iot/remote-recording/{session_id}` | Protected | Mobile lifecycle acknowledgements (`recording`, `rejected`, `uploading`, `completed`, `failed`) |
| `WS` | `/api/iot/ws?client_type=web\|mobile` | Protected (JSON auth frame) | Real-time command delivery, heartbeats (`ping`/`pong`), pairing updates, and session sync |

---

## Security and Privacy

- **Password Hashing:** Reader passwords and secret access passwords are stored using `PBKDF2-HMAC-SHA256` (`120,000` iterations) with random 16-byte salts (`backend/app/auth.py`).
- **Two-Tier Session Tokens:** Tokens are HMAC-SHA256 signed JSON payloads (`7`-day TTL) containing a `"protected"` boolean claim. Protected endpoints enforce `require_protected_user` (`403 Forbidden` if `"protected"` is false).
- **Per-User Data Isolation:** Every SQLite query for incidents, recordings, contacts, reports, check-ins, AI reports, and IoT devices filters by `user_id = current_user["sub"]`.
- **Abuser-Linked Contact Exclusion:** Emergency alert endpoints automatically exclude contacts flagged with `exclude_abuser_linked = 1`.
- **Local-First Audio & AI Processing:** Recordings stay on the local backend disk (`backend/audio_storage/`), and both `faster-whisper` and Ollama (`qwen3.5:4b`) process speech and text locally without external cloud AI calls.
- **Discreet UX Boundaries:** No overt safety notifications are shown on the decoy home screen; Siren Mode requires explicit confirmation; Quick Exit switches back to the decoy reader immediately (browser history is not wiped).
- **Production Hardening Notes:**
  - Always override the default `NOVELIST_SECRET_KEY` in production.
  - Restrict `allow_origins` in `backend/app/main.py` (currently `["*"]` for local/tunnel convenience) when deploying to a fixed domain.
  - Serve all web and mobile traffic over **HTTPS** in production (e.g., Vercel + Cloudflare Tunnel).

---

## Testing

### Backend Unit & Integration Tests (`pytest`)

```bash
cd backend
python -m pytest -v
```

Includes:
- `tests/test_iot_and_security.py` — Protected route enforcement against decoy tokens, incident ownership checks, IoT SOS/fall cancellation, and contact exclusion.
- `tests/test_local_ai.py` — Structured JSON validation for English, Bahasa Melayu, and Manglish transcripts, offline Ollama fallback safety, and AI support coach behavior.
- `tests/test_remote_band.py` — Phone pairing, WebSocket auth & command routing, idempotency, opt-in/mic permission enforcement, and remote recording session completion tests.
- `tests/test_stt.py` — End-to-end `/api/recordings` tests verifying English speech transcription, silent WAV `no_speech` detection without hallucination, 0-byte empty file handling, and `.m4a` extension preservation.

*(Verified: 13/13 tests passing.)*

### Web Frontend Lint & Production Build

```bash
cd frontend
npm run lint    # Runs oxlint (0 errors)
npm run build   # Runs tsc -b && vite build
```

### Mobile Typecheck & Bundle Verification

```bash
cd mobile
npx tsc --noEmit                        # TypeScript check (0 errors)
npx expo export --platform android      # Full Hermes JS bundle export check
```

*(Note: Physical microphone voice tests in Bahasa Melayu/Manglish and physical ESP32 BLE pairing require physical mobile hardware.)*

---

## Deployment Guide

### Option A: Hybrid Local Backend + Cloudflare Tunnel + Vercel (Web) + Expo (Mobile)

Because `faster-whisper` (STT), `qwen3.5:4b` (Ollama), and SQLite run locally on your machine, you can host the web frontend on **Vercel** and connect both **Vercel** and **Expo Mobile** to your local backend over HTTPS using **Cloudflare Tunnel**:

1. **Start Ollama & FastAPI Backend (Terminals 1 & 2):**
   ```bash
   ollama serve
   cd backend
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. **Start Cloudflare Tunnel (Terminal 3):**
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
   Copy the generated HTTPS URL (e.g., `https://example-name.trycloudflare.com`, without a trailing slash).
3. **Link Mobile (Expo):**
   Update `mobile/.env` with `EXPO_PUBLIC_API_URL=https://example-name.trycloudflare.com` and run:
   ```bash
   cd mobile
   npx expo start -c
   ```
4. **Deploy Web Frontend to Vercel:**
   ```bash
   cd frontend
   vercel env rm VITE_API_BASE_URL production -y
   # Set VITE_API_BASE_URL to your Cloudflare HTTPS URL, then deploy:
   vercel env add VITE_API_BASE_URL production
   vercel --prod
   ```
   *(You can also configure `VITE_API_BASE_URL` in the Vercel Dashboard under **Project -> Settings -> Environment Variables** and redeploy.)*

### Option B: Standalone Native Android Builds (EAS)

Configured via `mobile/eas.json`:
- Development client (required for physical ESP32 BLE via `react-native-ble-plx`):
  ```bash
  cd mobile
  npx eas-cli@latest build --profile development --platform android
  ```
- Preview APK:
  ```bash
  npx eas-cli@latest build --profile preview --platform android
  ```

---

## Screenshots and Demonstrations

> **Note:** Committed UI screenshots have not yet been added to a tracked repository folder (local review snapshots in `.impeccable/review/` are gitignored). Place finalized screenshots under `docs/screenshots/` and link them below before publishing.

| Screen | Placeholder Path | Description |
|---|---|---|
| **Decoy Reader (Web & Mobile)** | `docs/screenshots/decoy-reader.png` | Novel catalog, category filters, and hidden Account Settings entry |
| **Protected Dashboard** | `docs/screenshots/protected-home.png` | Safety & Wellbeing Shield (`0–5` hearts) and private dispatch actions |
| **Voice Capture & STT** | `docs/screenshots/voice-stt.png` | Language selector (`Auto / EN / BM`), live metering, and transcribed text |
| **Local AI Report Card** | `docs/screenshots/local-ai-report.png` | Structured `qwen3.5:4b` findings with `requires_human_review` status |
| **Safety Band Simulator / BLE** | `docs/screenshots/safety-band.png` | 3D/Mobile band controls, telemetry, and 6 interactive safety scenarios |

---

## Future Improvements

### Existing Capabilities
- Complete decoy-to-protected authentication split, incident/recording/report CRUD, local `faster-whisper` STT, local `qwen3.5:4b` AI analysis, Malaysian helpline directory, Safety & Wellbeing Shield, and Safety Band simulator + ESP32 GATT protocol.

### Potential Enhancements
- Live **IlmuCode (`ilmu-asr-v4.2`)** HTTP client integration when `ILMU_API_KEY` is configured.
- Live **Twilio** SMS/voice dispatch integration in `backend/app/iot.py` when credentials and explicit user consent are provided.
- End-to-end client-side encryption for audio recordings and incident notes, plus optional multi-device cloud database migration (PostgreSQL).
- Dedicated `.env.example` files and root `.gitignore` for `backend/novelist.db` and `backend/audio_storage/`.

### Known Limitations
- **Manglish & Bahasa Melayu STT Accuracy:** `WHISPER_MODEL_SIZE=base` works reliably for English and basic Malay, but code-switched Manglish benefits from upgrading to `WHISPER_MODEL_SIZE=small` or `medium` (higher RAM/CPU requirement).
- **On-Device Offline STT:** Mobile audio capture works locally, while transcription requires connectivity to the FastAPI backend.
- **OS Background Restrictions & Background Recording:** `mobile/app.json` configures `expo-audio` with `enableBackgroundRecording: true` and `FOREGROUND_SERVICE_MICROPHONE`. Applying native foreground-service/background-audio manifests requires building an Expo Development Build (`npx expo prebuild` / `eas build`); in Expo Go or when an app is force-closed/terminated by the OS, the phone cannot accept remote commands until reopened.
- **Physical Phone Required for Live Mic & Background Tests:** Automated `pytest` + WebSocket integration tests verify pairing, idempotency, permission checks, and recording upload; live physical-phone background minimization and real mic capture require testing on a physical Android/iOS device.
- **Quick Exit Scope:** Clicking Quick Exit hides the Protected Space immediately, but does not erase browser history or OS recent-app thumbnails.

---

## Contributors and License

- **Repository:** [TanSuChin/Novelist](https://github.com/TanSuChin/Novelist.git)
- **License:**
  - `mobile/LICENSE` contains the **MIT License** (`Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)`).
  - No separate root-level `LICENSE` file currently exists in the repository; consult the repository owner before commercial redistribution.
