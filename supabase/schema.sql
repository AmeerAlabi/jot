-- Jot schema (Postgres / Supabase). Money = integer naira. Invented data only.
create extension if not exists pgcrypto;

create table if not exists shops(id uuid primary key default gen_random_uuid(), name text not null);

create table if not exists customers(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops on delete cascade, name text not null,
  aliases text[] default '{}', phone text, notes text
);
create table if not exists items(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops on delete cascade, name text not null,
  unit text, stock_qty integer not null default 0, last_unit_price integer
);
create table if not exists sales(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops on delete cascade,
  customer_id uuid references customers, total integer not null, paid integer not null default 0,
  due_date date, source text check (source in ('text','voice','photo')), raw_input text,
  voided boolean not null default false, created_at timestamptz default now()
);
create table if not exists sale_lines(
  id uuid primary key default gen_random_uuid(),
  sale_id uuid references sales on delete cascade, item_id uuid references items,
  qty integer not null, unit_price integer not null, line_total integer not null
);
create table if not exists payments(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, sale_id uuid references sales,
  amount integer not null, voided boolean not null default false, created_at timestamptz default now()
);
create table if not exists stock_moves(
  id uuid primary key default gen_random_uuid(),
  item_id uuid references items, delta integer not null, reason text, ref_id uuid,
  created_at timestamptz default now()
);
create table if not exists reminders(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, tone text, language text, message text,
  status text default 'draft', created_at timestamptz default now()
);
create table if not exists call_logs(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, mode text, transcript jsonb, outcome jsonb,
  created_at timestamptz default now()
);
create table if not exists agent_events(
  id uuid primary key default gen_random_uuid(),
  run_id uuid, step integer, kind text, payload jsonb, ok boolean, latency_ms integer,
  created_at timestamptz default now()
);
create table if not exists import_batches(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops on delete cascade, photo_path text, rows jsonb,
  status text default 'review', created_at timestamptz default now()
);

-- Outstanding balance per customer: credit sales minus payments.
create or replace view customer_balances as
select c.id as customer_id, c.shop_id, c.name,
  coalesce((select sum(s.total) from sales s where s.customer_id=c.id and not s.voided),0)
  - coalesce((select sum(p.amount) from payments p where p.customer_id=c.id and not p.voided),0)
  - 0 as outstanding_gross
from customers c;
-- NOTE: sales.paid is money received at sale time; it is also recorded as a payment row,
-- so outstanding = sum(total) - sum(payments). The app writes both in one transaction.

-- ---- Demo access (invented data only; no logins in this prototype) ----
-- The app talks to Supabase with the publishable (anon) key, so grant it access
-- and keep row-level security off. NOT for real customer data.
alter table shops disable row level security;
alter table customers disable row level security;
alter table items disable row level security;
alter table sales disable row level security;
alter table sale_lines disable row level security;
alter table payments disable row level security;
alter table stock_moves disable row level security;
alter table reminders disable row level security;
alter table call_logs disable row level security;
alter table agent_events disable row level security;
alter table import_batches disable row level security;
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
