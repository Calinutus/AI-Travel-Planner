# AI Travel Planner


**Structured multi-day itineraries drafted by Gemini, grounded with live Google Places data, and routed via Google Routes with deterministic Haversine fallbacks.**


[![Next.js](https://img.shields.io/badge/Next.js-App_Router-black?style=flat-square&logo=next.js)](https://nextjs.org/)

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[![Gemini API](https://img.shields.io/badge/AI-Gemini_API-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)

[![Google Maps Platform](https://img.shields.io/badge/Maps-Places_%26_Routes-34A853?style=flat-square&logo=googlemaps&logoColor=white)](https://developers.google.com/maps)

[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1?style=flat-square)](https://zod.dev/)


</div>


> LLMs hallucinate closed venues and impossible travel times. This planner separates creative drafting from deterministic venue verification and route math.


<!-- Replace the path below once you add screenshots to docs/ or public/ -->

<!-- ![AI Travel Planner Workspace](./docs/preview.png) -->


---


## Why


Asking an LLM directly for a multi-day travel itinerary produces plausible-sounding prose that often includes non-existent venues, generic placeholders, or back-to-back stops hours apart. Conversely, standard map tools lack pacing, thematic curation, and constraint awareness.


This application splits itinerary generation into three explicit layers:


1. **Constrained AI Drafting:** Gemini generates a structured day-by-day draft bounded by Zod schemas, interest tags, budget, pace, and sanitized user constraints.

2. **Real-World Venue Grounding:** Each drafted stop is verified against the Google Places API to hydrate canonical addresses, coordinates, star ratings, and operational status—replacing unverified candidates before rendering.

3. **Deterministic Route & Schedule Engine:** A centralized `/api/routes` handler computes leg distances and durations via Google Routes (`computeRoutes`) with an automatic Haversine + mode-speed fallback, while client-side state recalculates sequential start times and day totals optimistically on every edit.


---


## Architecture & Pipeline Trace


```text

POST /api/plan

  ├─ 1. Validate request payload via Zod (destination ≤ 5 words, ≤ 12 interest tags, notes ≤ 200 chars)

  ├─ 2. Generate structured multi-day draft via Gemini API (src/lib/ai/)

  ├─ 3. Ground & verify stops via Google Places API (src/lib/maps/)

  │     ├─ Hydrate formattedAddress, lat/lng coordinates, rating & verification status

  │     └─ Auto-replace unverified or out-of-bounds stops

  └─ 4. Compute initial inter-stop leg metrics & return hydrated itinerary


Interactive Client Edits (src/app/page.tsx & ItineraryView.tsx)

  ├─ Drag-and-drop reorder (@dnd-kit)          ──▶ Optimistic UI update + sequential timestamp recalculation

  ├─ Per-leg mode toggle (Walk/Transit/Drive)  ──▶ POST /api/routes (single-leg)

  ├─ Full-day mode switch                      ──▶ Promise.all batch recalculation + mixed-mode detection

  └─ Copy Itinerary                            ──▶ Clean Markdown schedule & route summary export

```


---


## Key Features


- **Input Validation & Trip Configuration:** Enforces constraints across destination phrasing (up to 5 words), preset and custom interest tags (up to 12 tags), budget, pace, and sanitized special notes (up to 200 characters) before generating a trip.

- **AI Drafting & Venue Grounding:** Uses the Gemini API to generate structured day-by-day draft itineraries and hydrates stops with verified Google Places details, coordinates, addresses, and ratings where available.

- **Unified Route Calculation & Fallback:** Routes both single-leg mode switches (`{ origin, destination, travelMode }`) and multi-stop day recalculations (`{ travelMode, stops }`) through `POST /api/routes`, querying Google Routes (`computeRoutes`) and falling back smoothly to a local Haversine distance and mode-speed duration estimate when needed.

- **Optimistic Itinerary Editing & Parallel Recalculation:** Supports drag-and-drop stop reordering via `@dnd-kit`, stop removal, per-leg transport mode toggles, and full-day mode switching using `Promise.all` with mixed-mode state detection.

- **Automatic Schedule & Distance Sync:** Recomputes sequential stop start times, leg durations, active durations, and total day distances immediately after edits, and provides one-click Markdown export to clipboard.


---


## Guarantees vs. Fallbacks


| Layer | Primary Execution | Failure / Edge-Case Behavior |

| :--- | :--- | :--- |

| **Input & Payload Validation** | Client-side form guards + server-side Zod schemas (`src/lib/schemas/`) reject malformed destinations, oversized tag lists (`> 12`), and prompt bloat (`> 200` chars). | Returns structured `400` validation errors before invoking external AI or Maps APIs. |

| **Venue Grounding** | Google Places lookup resolves real place IDs, coordinates, formatted addresses, and ratings (`✓ Verified`). | Unverified or non-operational candidates are filtered/replaced; stops without ratings still render cleanly with verified address grounding. |

| **Route Metrics (`POST /api/routes`)** | Queries Google Routes API (`computeRoutes`) for exact `distanceMeters` and `duration` per transport mode (`WALK`, `TRANSIT`, `DRIVE`). | Automatically falls back to Haversine straight-line distance and mode-calibrated speed estimates so leg pills and day totals never break (`0.0 km`). |

| **Schedule & Timestamp Sync** | Recalculates every stop's arrival/start timestamp sequentially (`previousStart + visitDuration + legDuration`) after reordering, deletion, or mode switching. | Empty days (`0` stops) or single-stop days (`0` legs) safely evaluate to `0.0 km` and hide redundant leg connectors. |

| **Day-Level Transport Switcher** | Dispatches parallel recalculations via `Promise.all` across all legs in the target day and highlights the active day mode pill. | If a single leg is subsequently overridden to a different mode, the day switcher automatically enters an unhighlighted mixed-mode state. |


---


## API Reference


| Endpoint | Method | Request Body | Response |

| :--- | :--- | :--- | :--- |

| `/api/plan` | `POST` | `{ destination, days, pace, budget, interests, notes? }` | Validated, Google Places-grounded multi-day itinerary with initial inter-stop route legs. |

| `/api/routes` | `POST` | **Single leg:** `{ origin, destination, travelMode }`<br>**Batch day:** `{ travelMode, stops }` | Route `distanceMeters` and `durationSeconds` computed via Google Routes `computeRoutes` (or Haversine fallback). |


---


## Interactive Controls


| Action | UI Control | State & Schedule Effect |

| :--- | :--- | :--- |

| **Quick Presets** | Preset cards in `TripConfigurator` | Populates destination, day count, pace, budget, and curated interests in one click. |

| **Reorder Stops** | Drag handle (`@dnd-kit/sortable`) within a day | Updates stop sequence optimistically, rebuilds inter-stop legs, and shifts all downstream start times chronologically. |

| **Switch Single Leg Mode** | `Walk` · `Transit` · `Drive` pill between two stops | Calls `POST /api/routes` for that leg, updates leg distance/duration, recalculates subsequent stop start times, and updates day total distance. |

| **Switch Full Day Mode** | `Walk` · `Transit` · `Drive` pill in Day header | Runs parallel leg recalculations (`Promise.all`) across the entire day and syncs the day-level active mode indicator. |

| **Remove Stop** | `Remove` button on any stop card | Removes the venue, bridges adjacent stops with an updated leg, and recomputes active minutes and total distance. |

| **Export Itinerary** | `Copy Itinerary` button | Formats the active itinerary (day headers, focus, active time, total distance, stop timestamps, addresses, and leg summaries) as clean Markdown to the clipboard. |


---


## Tech Stack


- **Framework & UI:** Next.js (App Router), React, TypeScript, Tailwind CSS, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`

- **APIs & Route Logic:** Gemini API, Google Places API, Google Routes API (`computeRoutes`), Haversine distance/duration fallback

- **Validation & Tooling:** Zod, ESLint, `.env.example` / `.env.local`


---


## Project Structure


```text

src/

├── app/

│   ├── api/

│   │   ├── plan/

│   │   │   └── route.ts          # POST /api/plan — generates & hydrates itinerary

│   │   └── routes/

│   │       └── route.ts          # POST /api/routes — single-leg & batch route metrics

│   ├── layout.tsx

│   └── page.tsx                  # Main planner state, optimistic edits & leg/day recalculation

├── components/

│   └── planner/

│       ├── TripConfigurator.tsx  # Trip setup form, interest tags & notes input

│       ├── ItineraryView.tsx     # Day tabs, day/leg transport switchers, dnd-kit list & export

│       └── DayRouteMap.tsx       # Day route map visualization

└── lib/

    ├── ai/                       # Gemini draft generation & pipeline helpers

    ├── maps/                     # Google Places & Routes helpers

    ├── schemas/                  # Zod schemas & hydrated itinerary types

    ├── env.ts                    # Environment variable validation

    └── itinerary-export.ts       # Day distance & Markdown formatting utilities

```


---


## Getting Started


### Prerequisites


- **Node.js** `18+` and `npm`

- A **Gemini API key** from [Google AI Studio](https://aistudio.google.com/)

- A **Google Maps Platform API key** with **Places API (New)** and **Routes API** enabled


### Local Setup


1. **Clone the repository and install dependencies:**

   ```bash

   git clone <your-repo-url>

   cd <your-repo-folder>

   npm install

   ```


2. **Configure environment variables:**

   Copy `.env.example` to `.env.local` and fill in your API keys (validated at startup by `src/lib/env.ts`):

   ```bash

   cp .env.example .env.local

   ```


3. **Run the development server:**

   ```bash

   npm run dev

   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.
