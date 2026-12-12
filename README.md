# AI Travel Planner

A Next.js and TypeScript web application that generates travel itineraries via the Gemini API and lets users reorder stops with drag-and-drop. Updating stop order or per-leg transport modes recalculates trip timestamps.

### Key Details
- Uses the Gemini API to generate initial draft trip itineraries from user requests.
- Implements drag-and-drop stop reordering via `@dnd-kit` packages.
- Supports per-leg transport mode selection with live schedule time updates.
- Includes `.env.example` for configuring local API keys and environment variables.

### Tech Stack
- TypeScript, Next.js, React, `@dnd-kit`, Gemini API

### Run Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your required API keys:
   ```bash
   cp .env.example .env.local
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser
