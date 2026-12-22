# MediFlow Supabase Setup Guide

Production starter using **Supabase Auth**, **PostgreSQL**, **Row-Level Security (RLS)**, atomic **RPC functions**, and **append-only audit triggers** — paired with the zero-dependency browser adapter [`js/supabase-client.js`](../js/supabase-client.js).

> **GitHub Pages default:** The live demo continues to run in browser-local `localStorage` mode until you supply your own Supabase project URL and publishable (`anon`) key.

## 1. Create a Supabase Project & Apply the Schema

### Option A: Supabase Dashboard (No CLI)
1. Create a project at [supabase.com](https://supabase.com/).
2. Open **SQL Editor**, paste [`migrations/001_initial_schema.sql`](migrations/001_initial_schema.sql), and click **Run**.
3. Run [`seed.sql`](seed.sql) to populate the 8 catalog medications.

### Option B: Supabase CLI
```bash
supabase link --project-ref <your-project-ref>
supabase db push
psql "$SUPABASE_DB_URL" -f supabase/seed.sql
```

## 2. Configure Auth & Staff Roles

1. In **Authentication → URL Configuration**:
   - **Site URL:** your deployed frontend URL (e.g., `https://<username>.github.io/MediFlow_Frontend/`).
   - **Redirect URLs:** add `http://localhost:8000/**` for local testing.
2. Under **Authentication → Providers → Email**, keep **Confirm email** enabled and minimum password length at `8+` (also consider enabling MFA for staff accounts).
3. Public sign-ups are **locked to the `patient` role** inside `public.handle_new_user()` — client metadata cannot assign staff privileges.
4. To create staff accounts, invite them in **Authentication → Users**, then promote their role in the **SQL Editor**:

```sql
update public.profiles set role = 'reception' where email = 'reception@yourclinic.com';
update public.profiles set role = 'doctor'    where email = 'doctor@yourclinic.com';
update public.profiles set role = 'pharmacy'  where email = 'pharmacy@yourclinic.com';
update public.profiles set role = 'billing'   where email = 'billing@yourclinic.com';
```

## 3. Connect the Frontend Adapter

Add only your project URL and **publishable (`anon`) key** — never the `service_role` key (`js/supabase-client.js` explicitly refuses `service_role` JWTs):

```html
<meta name="mediflow-supabase-url" content="https://YOUR-PROJECT.supabase.co">
<meta name="mediflow-supabase-anon-key" content="YOUR-PUBLISHABLE-ANON-KEY">
```

```js
import { createSupabaseClient } from './js/supabase-client.js';

const sb = createSupabaseClient();
const { user } = await sb.signInWithPassword({ email: 'doctor@yourclinic.com', password: '...' });
const profile = await sb.getProfile(user.id);
const visits = await sb.listVisits();
```

## 4. Security Architecture Included

| Control | Implementation |
| :--- | :--- |
| **Row-Level Security** | Enabled on all 9 `public` tables (`profiles`, `token_counters`, `visits`, `appointments`, `inventory`, `invoices`, `med_reminders`, `patient_reports`, `audit_log`) |
| **Role-Escalation Defense** | `handle_new_user()` forces `'patient'`; `prevent_role_escalation()` blocks self-updating `profiles.role` |
| **Atomic Queue Tokens** | `next_visit_token()` RPC prevents duplicate `A-<n>` tokens under concurrent check-ins (`reception` only) |
| **Atomic Inventory** | `dispense_inventory()` RPC decrements stock only when `stock >= qty` (`pharmacy` only) |
| **Server-Side Pricing** | `create_consultation_invoice()` computes `$125.00` / `$200.00` inside PostgreSQL (`doctor`/`billing` only) |
| **Append-Only Audit Log** | Triggers log changes to `visits`, `invoices`, `inventory`, and `patient_reports`; staff have read-only access with zero client write policies |

## 5. Compliance Note Before Real PHI

Do **not** store real patient data (PHI) on free/uncontracted tiers. Before clinical production use:
- Enable HIPAA/DPDP-compliant infrastructure (e.g., Supabase Pro/Team with a signed BAA where applicable).
- Enable encrypted backups, MFA for all staff, rate limiting, and audit-log retention monitoring.
- Wire each dashboard controller (`js/pages/*.js`) to call `createSupabaseClient()` instead of `localStorage` once your project credentials are ready.
