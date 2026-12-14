# PlayVault Admin — Gaming Accounts Management Dashboard

Centralized PlayStation gaming accounts inventory, six-slot customer assignment, and audit system built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **React Router**, and **Supabase PostgreSQL**.

## Prerequisites

- **Node.js** 18+ (20+ recommended)
- **npm** 9+
- A **Supabase** project (for PostgreSQL, Auth, Row Level Security, and Edge Functions)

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

   > **Note:** Never place `SUPABASE_SERVICE_ROLE_KEY` or `CREDENTIAL_ENCRYPTION_KEY` in `.env` with a `VITE_` prefix. Those secrets belong strictly on the server / Supabase Edge Function secrets.

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000` in your browser.

   *(If `.env` Supabase keys are not set yet, the dashboard safely loads isolated fictional demo data for **FC27**, **GTA VI**, and **PES19** so you can explore the UI immediately.)*

## Supabase Database & Security Setup

1. Open your Supabase project's **SQL Editor** and run:
   - `supabase/migrations/001_initial_schema.sql` (creates `admin_users`, `games`, `gaming_accounts`, `customers`, `assignments`, `assignment_history`, RLS policies, and atomic RPCs)
   - `supabase/seed.sql` (seeds `FC27`, `GTA VI`, `PES19`, and 4 fictional test accounts per game)

2. Deploy the server-side credential encryption Edge Function:

   ```bash
   supabase functions deploy credentials-crypto
   supabase secrets set CREDENTIAL_ENCRYPTION_KEY=$(openssl rand -hex 32)
   ```

3. Create an administrator account in **Supabase Authentication** and register their User UUID in `public.admin_users`:

   ```sql
   INSERT INTO public.admin_users (user_id, email, role)
   VALUES ('<AUTH_USER_UUID>', 'admin@example.com', 'super_admin');
   ```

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
- `supabase/` — PostgreSQL migrations, seed script, and `credentials-crypto` Edge Function
