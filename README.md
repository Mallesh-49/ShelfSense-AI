# Smart Pantry AI

**Intelligent Food Inventory, Expiration Tracking & Waste Reduction Platform for Indian Households.**

## Live Demo

**[Open Smart Pantry AI →](https://ais-pre-ogkpvcm5s37esdbyruz26s-1022875775035.asia-northeast1.run.app)**

> **Dual-Backend Note:** This live preview environment runs Node.js/TypeScript rather than a Java/JVM runtime, so the running preview uses **Express + TypeScript (`server.ts`)** backed by **Cloud SQL for PostgreSQL + Drizzle ORM + Firebase Authentication + Google Gemini API**. A complete, standalone **Java 21 + Spring Boot 3.4 + Spring Security + JWT + Flyway + PostgreSQL + OpenAPI + JUnit 5** backend is also included in **`/backend-springboot/`** for running locally with Maven.

## Architecture

```text
React 19 + Vite + Tailwind CSS + Recharts
        │  (Authorization: Bearer <Firebase ID Token>)
        ▼
Express REST API (server.ts)
  ├── Middleware: Firebase Admin JWT verification (src/middleware/auth.ts)
  ├── Services:
  │     ├── User Sync & Indian Household Seeder (src/server/services/userService.ts)
  │     ├── Expiration & Notification Deduplication (notificationService.ts)
  │     ├── Gemini Recipe, Grocery Parser & Shopping Engine (geminiService.ts)
  │     ├── Rule-Based Indian Recipe Fallback (ruleBasedRecipes.ts)
  │     └── Gamification & Sustainability Scoring (gamificationService.ts)
  └── Data Layer: Drizzle ORM + pg.Pool (Cloud SQL PostgreSQL)
```

## Database Schema (10 Normalized Tables)

```text
users ──┬──< pantry_items ──< notifications (unique user_id + event_key)
        ├──< recipes ──< recipe_ingredients
        ├──< consumption_records (consumed | wasted, non-double-counted)
        ├──< shopping_lists ──< shopping_list_items
        └──< user_achievements >── achievements
```

- `users`: Firebase `uid`, cuisine preference, dietary preference, household size, INR budget, monthly waste goal, alert window.
- `pantry_items`: Category, quantity, unit, purchase price (INR), purchase date, expiration date, storage location.
- `recipes` & `recipe_ingredients`: Saved/generated dishes, expiring items rescued, substitutes, cooking instructions, source (`ai` | `rule_based`).
- `consumption_records`: Separate `consumed` vs `wasted` entries with kg-equivalent weight and estimated INR value.
- `shopping_lists` & `shopping_list_items`: Checklist items with duplicate-pantry detection and estimated INR cost.
- `notifications`: Deduplicated expiration alerts (`warning`, `urgent`, `expired`).
- `achievements` & `user_achievements`: Real activity-backed sustainability badges.

## Key API Endpoints

- **Auth & Profile**: `GET /api/auth/me`, `PUT /api/auth/profile`
- **Pantry**: `GET /api/items`, `POST /api/items`, `PUT /api/items/:id`, `DELETE /api/items/:id`, `GET /api/items/expiring`, `GET /api/items/expired`
- **Recipes & AI**: `GET /api/recipes/suggest`, `POST /api/recipes/ai-generate`, `POST /api/recipes/:id/confirm-cooked`, `POST /api/ai/parse-groceries`, `POST /api/ai/query`
- **Consumption & Waste**: `GET /api/consumption`, `POST /api/consumption`, `GET /api/consumption/summary`
- **Shopping List**: `GET /api/shopping-lists`, `POST /api/shopping-lists/:id/items`, `POST /api/shopping-lists/ai-suggest`, `PUT /api/shopping-lists/items/:itemId`, `DELETE /api/shopping-lists/items/:itemId`
- **Analytics & Gamification**: `GET /api/analytics/dashboard`, `GET /api/analytics/waste-trends`, `GET /api/analytics/category-distribution`, `GET /api/achievements`, `GET /api/achievements/progress`
- **Notifications**: `GET /api/notifications`, `PUT /api/notifications/:id/read`, `PUT /api/notifications/read-all`

## Local Setup

1. Configure environment variables (`GEMINI_API_KEY`, `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, and `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` for schema pushes).
2. Install packages: `npm install`
3. Push Drizzle schema to PostgreSQL: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
4. Start the full-stack server: `npm run dev` (serves on `http://localhost:3000`).

## First-Run Starter Data

On first Google sign-in, each household automatically receives a realistic set of Indian pantry staples (spinach, tomatoes, paneer, milk, curd, bananas, mangoes, coriander, onions, potatoes, Sona Masoori rice, toor dal, turmeric, tea), 4 months of consumption/waste history for analytics charts, an active shopping list, 2 starter recipes, and deduplicated expiration alerts.
