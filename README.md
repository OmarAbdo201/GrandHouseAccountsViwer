# Grand House Admin — Gaming Accounts Management Dashboard

Centralized PlayStation gaming accounts inventory, six-slot customer assignment, and audit system built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **React Router**, and **Supabase PostgreSQL**.

## Prerequisites

- **Node.js** 18+ (20+ recommended)
- **npm** 9+
- A **Supabase** project (for PostgreSQL, Auth, and Row Level Security)

## Quick Start

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env` and fill in your Supabase public keys:

   ```bash
   cp .env.example .env
   ```

   Edit `.env`:

   ```env
   VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
   ```

   > **Note:** Never place `SUPABASE_SERVICE_ROLE_KEY` in `.env` with a `VITE_` prefix. It belongs strictly on the server.

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000` in your browser.

   *(If `.env` Supabase keys are not set yet, the dashboard safely loads isolated fictional demo data for **FC27**, **GTA VI**, and **PES19** so you can explore the UI immediately.)*

## Supabase Database & Security Setup

1. In the Supabase **SQL Editor**, run the migrations in order:
   `001` → `002` → `003` → `004` → `005` → `006` → `007` → `008` → `009` → `010`
   (files in `supabase/migrations/`). Credentials are stored as plaintext
   in `gaming_accounts.password` / `backup_codes` (migration 007);
   access is restricted to authenticated admins by RLS + `is_admin()`.
   Migration 009 removes the retired private-access rate-limit table.
   Optionally run `supabase/verify_deployment.sql` (read-only) afterwards.

2. Create accounts in **Supabase Dashboard → Authentication → Users →
   Add user** (email + password, confirm the email). There is no
   sign-up page in the app, and migration 010 automatically registers
   every auth user in `public.admin_users` as an admin — no manual
   insert needed. Because of that, keep **"Allow new users to sign
   up" OFF** in Authentication settings so only you can create
   accounts.

3. Open the site and sign in on the Login page with that email and
   password (`supabase.auth.signInWithPassword`). The session is
   restored automatically on refresh; **Logout** in the sidebar signs
   out. No Edge Functions or extra secrets are required.

## Available Scripts

- `npm run dev` — Start Vite dev server on port 3000
- `npm run build` — Build production bundle to `dist/`
- `npm run preview` — Preview production build locally
- `npm run lint` — Run TypeScript type check (`tsc --noEmit`)

## Project Structure

- `src/types/` — Domain TypeScript interfaces (`Game`, `GamingAccount`, `AssignmentRecord`, `Customer`, `CsvAccountRow`)
- `src/config/` — Slot mapping (`slots.config.ts`) and initial game seed definitions (`games.config.ts`)
- `src/lib/` — Supabase client initialization (`supabase.ts`)
- `src/services/` — Data access & Supabase integration (`gameService.ts`)
- `src/context/` — Global isolated game & inventory state (`AccountsContext.tsx`)
- `src/hooks/` — Reusable hooks (`useAccountStats.ts`)
- `src/layouts/` — Application shell (`AppLayout.tsx`)
- `src/components/` — Reusable UI components (`Sidebar`, `TopBar`, `GameSelector`, `AddGameModal`, `StatCard`, `EmptyState`)
- `src/pages/` — Route pages (`DashboardPage`, `AssignAccountPage`, `ManageAccountsPage`, `CustomersPage`, `ActivityHistoryPage`, `SettingsPage`)
- `supabase/` — PostgreSQL migrations and seed script (no Edge Functions)
