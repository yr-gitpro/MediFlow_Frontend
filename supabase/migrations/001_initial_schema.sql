-- MediFlow Supabase Initial Schema (PostgreSQL + Supabase Auth + RLS)
-- Safe to run in the Supabase SQL Editor or via `supabase db push`.
-- Important: Never expose the `service_role` key to browser clients.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    name text not null check (char_length(trim(name)) >= 2),
    email text unique not null,
    phone text check (phone is null or phone ~ '^[0-9]{10}$'),
    role text not null default 'patient' check (role in ('patient', 'reception', 'doctor', 'pharmacy', 'billing')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.token_counters (
    counter_date date primary key default current_date,
    last_number integer not null default 40 check (last_number >= 0)
);

create table if not exists public.visits (
    id uuid primary key default gen_random_uuid(),
    token text not null,
    visit_date date not null default current_date,
    patient_user_id uuid references public.profiles (id) on delete set null,
    patient_name text not null check (char_length(trim(patient_name)) >= 2),
    patient_phone text not null check (patient_phone ~ '^[0-9]{10}$'),
    consultation_type text not null default 'general' check (consultation_type in ('general', 'specialist')),
    age_sex text not null default 'Not recorded',
    allergies text not null default '',
    complaint text not null default 'Not recorded',
    temp text not null default 'Pending triage',
    bp text not null default 'Pending triage',
    spo2 text not null default 'Pending triage',
    clinical_notes text not null default '',
    prescribed_meds jsonb not null default '[]'::jsonb,
    dispensed_meds jsonb not null default '[]'::jsonb,
    status text not null default 'Waiting' check (status in ('Waiting', 'Consulted', 'Dispensed', 'Completed', 'Cancelled')),
    created_by uuid references public.profiles (id) on delete set null,
    consulted_by uuid references public.profiles (id) on delete set null,
    dispensed_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    consulted_at timestamptz,
    dispensed_at timestamptz,
    completed_at timestamptz,
    cancelled_at timestamptz,
    unique (visit_date, token)
);

create table if not exists public.appointments (
    id uuid primary key default gen_random_uuid(),
    patient_user_id uuid references public.profiles (id) on delete set null,
    patient_name text not null check (char_length(trim(patient_name)) >= 2),
    patient_phone text not null check (patient_phone ~ '^[0-9]{10}$'),
    appointment_date date not null,
    appointment_time time not null,
    consultation_type text not null default 'general' check (consultation_type in ('general', 'specialist')),
    reason text not null default '',
    status text not null default 'Scheduled' check (status in ('Scheduled', 'Checked In', 'Cancelled')),
    checked_in_visit_id uuid references public.visits (id) on delete set null,
    created_at timestamptz not null default now()
);

create table if not exists public.inventory (
    id text primary key,
    name text unique not null check (char_length(trim(name)) >= 2),
    dose text not null default 'Standard',
    unit_price numeric(10, 2) not null check (unit_price >= 0),
    stock integer not null default 0 check (stock >= 0),
    low_stock_threshold integer not null default 15 check (low_stock_threshold >= 0),
    updated_at timestamptz not null default now()
);

create table if not exists public.invoices (
    id uuid primary key default gen_random_uuid(),
    visit_id uuid references public.visits (id) on delete set null,
    token text not null,
    patient_user_id uuid references public.profiles (id) on delete set null,
    patient_name text not null,
    patient_phone text,
    description text not null,
    line_items jsonb not null default '[]'::jsonb,
    amount numeric(10, 2) not null check (amount >= 0),
    status text not null default 'Pending' check (status in ('Pending', 'Paid')),
    payment_method text check (payment_method is null or payment_method in ('Cash', 'Card', 'UPI / Bank Transfer', 'Insurance')),
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    paid_at timestamptz
);

create table if not exists public.med_reminders (
    id uuid primary key default gen_random_uuid(),
    visit_id uuid references public.visits (id) on delete set null,
    patient_user_id uuid references public.profiles (id) on delete set null,
    patient_name text not null,
    patient_phone text,
    name text not null,
    schedule text not null,
    taken boolean not null default false,
    created_at timestamptz not null default now()
);

create table if not exists public.patient_reports (
    id uuid primary key default gen_random_uuid(),
    patient_user_id uuid not null references public.profiles (id) on delete cascade,
    patient_name text not null,
    patient_phone text,
    pain_level text not null check (pain_level in ('mild', 'moderate', 'severe')),
    symptoms text not null check (char_length(trim(symptoms)) >= 3),
    reviewed boolean not null default false,
    reviewed_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    reviewed_at timestamptz
);

create table if not exists public.audit_log (
    id bigint generated always as identity primary key,
    actor_id uuid references public.profiles (id) on delete set null,
    actor_role text,
    action text not null,
    resource text not null,
    resource_id text,
    detail text,
    created_at timestamptz not null default now()
);

-- Indexes for common queue, portal, and audit queries
create index if not exists idx_visits_date_status on public.visits (visit_date, status);
create index if not exists idx_visits_patient_user on public.visits (patient_user_id);
create index if not exists idx_visits_patient_phone on public.visits (patient_phone);
create index if not exists idx_appointments_date on public.appointments (appointment_date, appointment_time);
create index if not exists idx_invoices_status on public.invoices (status, created_at desc);
create index if not exists idx_invoices_patient_user on public.invoices (patient_user_id);
create index if not exists idx_reminders_patient_user on public.med_reminders (patient_user_id);
create index if not exists idx_reports_patient_user on public.patient_reports (patient_user_id);
create index if not exists idx_audit_created_at on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Helper Functions & Security Triggers
-- ---------------------------------------------------------------------------

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(public.current_user_role() in ('reception', 'doctor', 'pharmacy', 'billing'), false);
$$;

-- Automatically provision a profile on Supabase Auth signup.
-- Always forces role = 'patient' regardless of client metadata to block privilege escalation.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_name text;
    v_phone text;
begin
    v_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1));
    if char_length(v_name) < 2 then
        v_name := 'Patient';
    end if;
    v_phone := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');
    if v_phone is not null and v_phone !~ '^[0-9]{10}$' then
        v_phone := null;
    end if;

    insert into public.profiles (id, name, email, phone, role)
    values (new.id, v_name, lower(new.email), v_phone, 'patient')
    on conflict (id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Defense in depth: prevent non-admin sessions from changing their own role.
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.role is distinct from old.role and coalesce(auth.role(), '') not in ('service_role', '') then
        raise exception 'Only an administrator using the service role may change user roles.';
    end if;
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.profiles;
create trigger trg_prevent_role_escalation
    before update on public.profiles
    for each row execute function public.prevent_role_escalation();

-- Append-only audit trigger (no credentials or tokens stored)
create or replace function public.log_audit_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_record_id text;
    v_detail text;
begin
    v_record_id := coalesce(
        case when tg_op = 'DELETE' then old.id::text else new.id::text end,
        ''
    );
    if tg_table_name = 'visits' and tg_op <> 'DELETE' then
        v_detail := format('token=%s status=%s', new.token, new.status);
    elsif tg_table_name = 'invoices' and tg_op <> 'DELETE' then
        v_detail := format('token=%s status=%s amt=%s', new.token, new.status, new.amount);
    elsif tg_table_name = 'inventory' and tg_op <> 'DELETE' then
        v_detail := format('stock=%s price=%s', new.stock, new.unit_price);
    elsif tg_table_name = 'patient_reports' and tg_op <> 'DELETE' then
        v_detail := format('pain=%s reviewed=%s', new.pain_level, new.reviewed);
    end if;

    insert into public.audit_log (actor_id, actor_role, action, resource, resource_id, detail)
    values (
        auth.uid(),
        public.current_user_role(),
        lower(tg_table_name || '.' || tg_op),
        tg_table_name,
        v_record_id,
        v_detail
    );
    return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_audit_visits on public.visits;
create trigger trg_audit_visits
    after insert or update on public.visits
    for each row execute function public.log_audit_change();

drop trigger if exists trg_audit_invoices on public.invoices;
create trigger trg_audit_invoices
    after insert or update on public.invoices
    for each row execute function public.log_audit_change();

drop trigger if exists trg_audit_inventory on public.inventory;
create trigger trg_audit_inventory
    after insert or update on public.inventory
    for each row execute function public.log_audit_change();

drop trigger if exists trg_audit_reports on public.patient_reports;
create trigger trg_audit_reports
    after insert or update on public.patient_reports
    for each row execute function public.log_audit_change();

-- ---------------------------------------------------------------------------
-- 3. Atomic RPC Functions (Server-Side Token, Pricing & Stock Enforcement)
-- ---------------------------------------------------------------------------

create or replace function public.next_visit_token(p_date date default current_date)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
    v_num integer;
begin
    if public.current_user_role() <> 'reception' then
        raise exception 'Only reception staff may allocate queue tokens.' using errcode = '42501';
    end if;

    insert into public.token_counters (counter_date, last_number)
    values (p_date, 41)
    on conflict (counter_date)
    do update set last_number = public.token_counters.last_number + 1
    returning last_number into v_num;

    return 'A-' || v_num::text;
end;
$$;

create or replace function public.dispense_inventory(p_item_id text, p_qty integer)
returns public.inventory
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.inventory;
begin
    if public.current_user_role() <> 'pharmacy' then
        raise exception 'Only pharmacy staff may dispense inventory.' using errcode = '42501';
    end if;
    if p_qty is null or p_qty < 1 or p_qty > 500 then
        raise exception 'Quantity must be between 1 and 500.';
    end if;

    update public.inventory
    set stock = stock - p_qty,
        updated_at = now()
    where id = p_item_id
      and stock >= p_qty
    returning * into v_row;

    if not found then
        raise exception 'Insufficient stock or unknown inventory item: %', p_item_id;
    end if;

    return v_row;
end;
$$;

create or replace function public.create_consultation_invoice(p_visit_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public
as $$
declare
    v_visit public.visits;
    v_fee numeric(10, 2);
    v_label text;
    v_invoice public.invoices;
begin
    if public.current_user_role() not in ('doctor', 'billing') then
        raise exception 'Only doctor or billing staff may issue consultation invoices.' using errcode = '42501';
    end if;

    select * into v_visit from public.visits where id = p_visit_id;
    if not found then
        raise exception 'Visit not found: %', p_visit_id;
    end if;

    if v_visit.consultation_type = 'specialist' then
        v_fee := 200.00;
        v_label := 'Specialist Consultation';
    else
        v_fee := 125.00;
        v_label := 'General Consultation';
    end if;

    insert into public.invoices (
        visit_id, token, patient_user_id, patient_name, patient_phone,
        description, line_items, amount, status, created_by
    )
    values (
        v_visit.id, v_visit.token, v_visit.patient_user_id, v_visit.patient_name, v_visit.patient_phone,
        v_label,
        jsonb_build_array(jsonb_build_object('label', v_label, 'qty', 1, 'unitPrice', v_fee, 'lineTotal', v_fee)),
        v_fee,
        'Pending',
        auth.uid()
    )
    returning * into v_invoice;

    return v_invoice;
end;
$$;

revoke all on function public.next_visit_token(date) from public, anon;
grant execute on function public.next_visit_token(date) to authenticated;

revoke all on function public.dispense_inventory(text, integer) from public, anon;
grant execute on function public.dispense_inventory(text, integer) to authenticated;

revoke all on function public.create_consultation_invoice(uuid) from public, anon;
grant execute on function public.create_consultation_invoice(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row-Level Security (RLS) Policies
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.token_counters enable row level security;
alter table public.visits enable row level security;
alter table public.appointments enable row level security;
alter table public.inventory enable row level security;
alter table public.invoices enable row level security;
alter table public.med_reminders enable row level security;
alter table public.patient_reports enable row level security;
alter table public.audit_log enable row level security;

-- profiles
create policy "profiles_select_own_or_staff" on public.profiles
    for select to authenticated
    using (id = auth.uid() or public.is_staff());

create policy "profiles_update_own_safe" on public.profiles
    for update to authenticated
    using (id = auth.uid())
    with check (id = auth.uid() and role = public.current_user_role());

-- token_counters: intentionally no client policies (RPC only)

-- visits
create policy "visits_select_staff_or_owner" on public.visits
    for select to authenticated
    using (public.is_staff() or patient_user_id = auth.uid());

create policy "visits_insert_reception" on public.visits
    for insert to authenticated
    with check (public.current_user_role() = 'reception' and status = 'Waiting');

create policy "visits_update_reception" on public.visits
    for update to authenticated
    using (public.current_user_role() = 'reception')
    with check (public.current_user_role() = 'reception' and status in ('Waiting', 'Cancelled'));

create policy "visits_update_doctor" on public.visits
    for update to authenticated
    using (public.current_user_role() = 'doctor')
    with check (public.current_user_role() = 'doctor' and status in ('Waiting', 'Consulted'));

create policy "visits_update_pharmacy" on public.visits
    for update to authenticated
    using (public.current_user_role() = 'pharmacy')
    with check (public.current_user_role() = 'pharmacy' and status in ('Consulted', 'Dispensed'));

create policy "visits_update_billing" on public.visits
    for update to authenticated
    using (public.current_user_role() = 'billing')
    with check (public.current_user_role() = 'billing' and status in ('Dispensed', 'Consulted', 'Completed'));

-- appointments
create policy "appointments_select_staff_or_owner" on public.appointments
    for select to authenticated
    using (public.current_user_role() in ('reception', 'doctor') or patient_user_id = auth.uid());

create policy "appointments_insert_reception_or_patient" on public.appointments
    for insert to authenticated
    with check (
        public.current_user_role() = 'reception'
        or (public.current_user_role() = 'patient' and patient_user_id = auth.uid())
    );

create policy "appointments_update_reception" on public.appointments
    for update to authenticated
    using (public.current_user_role() = 'reception')
    with check (public.current_user_role() = 'reception');

-- inventory
create policy "inventory_select_pharmacy_or_doctor" on public.inventory
    for select to authenticated
    using (public.current_user_role() in ('pharmacy', 'doctor'));

create policy "inventory_insert_pharmacy" on public.inventory
    for insert to authenticated
    with check (public.current_user_role() = 'pharmacy');

create policy "inventory_update_pharmacy" on public.inventory
    for update to authenticated
    using (public.current_user_role() = 'pharmacy')
    with check (public.current_user_role() = 'pharmacy');

-- invoices
create policy "invoices_select_billing_or_owner" on public.invoices
    for select to authenticated
    using (public.current_user_role() = 'billing' or patient_user_id = auth.uid());

create policy "invoices_insert_staff" on public.invoices
    for insert to authenticated
    with check (public.current_user_role() in ('doctor', 'pharmacy', 'billing'));

create policy "invoices_update_billing" on public.invoices
    for update to authenticated
    using (public.current_user_role() = 'billing')
    with check (public.current_user_role() = 'billing');

-- med_reminders
create policy "reminders_select_owner_or_pharmacy" on public.med_reminders
    for select to authenticated
    using (patient_user_id = auth.uid() or public.current_user_role() in ('pharmacy', 'doctor'));

create policy "reminders_insert_pharmacy" on public.med_reminders
    for insert to authenticated
    with check (public.current_user_role() = 'pharmacy');

create policy "reminders_update_owner" on public.med_reminders
    for update to authenticated
    using (patient_user_id = auth.uid())
    with check (patient_user_id = auth.uid());

create policy "reminders_delete_owner" on public.med_reminders
    for delete to authenticated
    using (patient_user_id = auth.uid());

-- patient_reports
create policy "reports_select_doctor_or_owner" on public.patient_reports
    for select to authenticated
    using (public.current_user_role() = 'doctor' or patient_user_id = auth.uid());

create policy "reports_insert_patient" on public.patient_reports
    for insert to authenticated
    with check (public.current_user_role() = 'patient' and patient_user_id = auth.uid());

create policy "reports_update_doctor" on public.patient_reports
    for update to authenticated
    using (public.current_user_role() = 'doctor')
    with check (public.current_user_role() = 'doctor');

-- audit_log: staff read-only; inserts performed solely by SECURITY DEFINER trigger
create policy "audit_select_staff" on public.audit_log
    for select to authenticated
    using (public.is_staff());
