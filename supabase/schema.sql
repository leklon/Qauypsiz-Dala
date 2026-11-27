-- Выполните этот SQL один раз в Supabase -> SQL Editor -> New query -> Run

create table if not exists public.reports (
  id text primary key,
  title text not null,
  description text not null,
  lat double precision not null,
  lng double precision not null,
  address text not null,
  category text not null default 'other',
  category_label text not null default '',
  urgency text not null default 'medium',
  urgency_label text not null default '',
  authority text not null default '',
  authority_contact text not null default '',
  legal_reference text not null default '',
  sla_days integer not null default 3,
  formal_appeal text not null default '',
  status text not null default 'new',
  supports integer not null default 1,
  merged_count integer not null default 1,
  photo_data_url text,
  resolution_photo_data_url text,
  official_comment text,
  ai_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists reports_created_at_idx on public.reports (created_at desc);
create index if not exists reports_status_idx on public.reports (status);

grant all on table public.reports to service_role;
