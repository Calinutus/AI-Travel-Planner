# AI Travel Planner

A Next.js App Router and TypeScript web application that generates structured multi-day travel itineraries via the Gemini API, grounds venues with Google Places data, and computes route metrics through a centralized `/api/routes` handler with resilient Haversine fallbacks. Interactive itinerary edits—including `@dnd-kit` drag-and-drop stop reordering, stop removal, and per-leg or full-day transport mode switching (`Walk`, `Transit`, `Drive`)—update UI state optimistically and recompute sequential start times, leg durations, and day-level distances.

## Key Features
- **Input Validation & Trip Configuration:** Enforces constraints across destination phrasing (up to 5 words), preset and custom interest tags (up to 12 tags), travel mode, budget, pace, and sanitized special notes (up to 200 characters) before generating a trip.
- **AI Drafting & Venue Grounding:** Uses the Gemini API to generate structured day-by-day draft itineraries and hydrates stops with verified Google Places details, coordinates, addresses, and ratings where available.
- **Unified Route Calculation & Fallback:** Routes both single-leg mode switches (`{ origin, destination, travelMode }`) and multi-stop day recalculations (`{ travelMode, stops }`) through `POST /api/routes`, querying Google Routes (`computeRoutes`) and falling back smoothly to a local Haversine distance and mode-speed duration estimate when needed.
- **Optimistic Itinerary Editing & Parallel Recalculation:** Supports drag-and-drop stop reordering via `@dnd-kit`, stop removal, per-leg transport mode toggles, and full-day mode switching using `Promise.all` with mixed-mode state detection.
- **Automatic Schedule & Distance Sync:** Recomputes sequential stop start times, leg durations, active durations, and total day distances immediately after edits, and provides one-click Markdown export to clipboard.

## Tech Stack
- **Framework & UI:** Next.js (App Router), React, TypeScript, Tailwind CSS, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **APIs & Route Logic:** Gemini API, Google Places API, Google Routes API (`computeRoutes`), Haversine distance/duration fallback
- **Validation & Tooling:** Zod, ESLint, `.env.example` / `.env.local`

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
### Run Locally
1. Install dependencies:
   ```bash
   npm install
   
2. Copy `.env.example` to `.env.local` and add your required API keys:
   ```bash
   cp .env.example .env.local
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser
