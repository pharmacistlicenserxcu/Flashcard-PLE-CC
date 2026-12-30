-- ============================================================================
-- Migration: 20261231_clinical_infographics.sql
-- Feature: Integrated Interactive Clinical HTML Infographic Hub & Admin Studio
-- Project: PLE-CC Quiz Practice (RxCU StudyHub) — vaeobhcaqhzjedlqcidy
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- 1. Main Clinical Infographics Table
create table if not exists public.clinical_infographics (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) > 0),
  subtitle text not null default '',
  top_tag text not null default 'CC' check (top_tag in ('CC', 'IP', 'PC', 'CLASSROOM')),
  bank text not null default 'CC' check (bank in ('CC', 'IP', 'PC', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5')),
  course_code text not null default '',
  track text not null default 'Clinic' check (track in ('Clinic', 'Product', 'SAP')),
  topic text not null default '',
  subtopic text not null default '',
  tags text[] not null default '{}'::text[],
  html_content text not null check (char_length(html_content) <= 1500000),
  theme_config jsonb not null default '{}'::jsonb,
  cover_image_url text not null default '',
  chapter_count integer not null default 1 check (chapter_count >= 1),
  has_interactive boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'published')),
  version integer not null default 1 check (version >= 1),
  updated_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clinical_infographics_catalog
  on public.clinical_infographics (status, top_tag, track, updated_at desc);

create index if not exists idx_clinical_infographics_topic
  on public.clinical_infographics (topic);

create index if not exists idx_clinical_infographics_bank
  on public.clinical_infographics (bank);

-- Auto-update updated_at trigger
create or replace function public.tg_set_clinical_infographics_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_clinical_infographics_updated_at on public.clinical_infographics;
create trigger set_clinical_infographics_updated_at
  before update on public.clinical_infographics
  for each row
  execute function public.tg_set_clinical_infographics_updated_at();

-- 2. Revisions Snapshot Table
create table if not exists public.clinical_infographic_revisions (
  id bigserial primary key,
  infographic_id uuid not null references public.clinical_infographics(id) on delete cascade,
  version integer not null,
  title text not null,
  html_content text not null,
  theme_config jsonb not null default '{}'::jsonb,
  change_note text not null default '',
  saved_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_clinical_infographic_revisions_lookup
  on public.clinical_infographic_revisions (infographic_id, version desc, created_at desc);

-- 3. Media Assets Table (for Studio Media Drawer reuse)
create table if not exists public.clinical_infographic_media (
  id uuid primary key default gen_random_uuid(),
  infographic_slug text not null,
  storage_path text unique not null,
  public_url text not null,
  alt_text text not null default '',
  width integer not null default 0,
  height integer not null default 0,
  size_bytes integer not null default 0,
  uploaded_by text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_clinical_infographic_media_slug
  on public.clinical_infographic_media (infographic_slug, created_at desc);

-- 4. Strict Security / RLS: Zero Direct Client Table Access
alter table public.clinical_infographics enable row level security;
alter table public.clinical_infographic_revisions enable row level security;
alter table public.clinical_infographic_media enable row level security;

revoke all on table public.clinical_infographics from anon, authenticated;
revoke all on table public.clinical_infographic_revisions from anon, authenticated;
revoke all on table public.clinical_infographic_media from anon, authenticated;
revoke all on sequence public.clinical_infographic_revisions_id_seq from anon, authenticated;

grant all on table public.clinical_infographics to service_role;
grant all on table public.clinical_infographic_revisions to service_role;
grant all on table public.clinical_infographic_media to service_role;
grant usage, select on sequence public.clinical_infographic_revisions_id_seq to service_role;

-- 5. Public-Read Storage Bucket: infographic-media (3 MiB cap, WebP/PNG/JPEG/SVG)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'infographic-media',
  'infographic-media',
  true,
  3145728,
  array['image/webp', 'image/png', 'image/jpeg', 'image/svg+xml']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Allow public read of images on CDN; writes strictly via service_role in Edge Function
drop policy if exists "Public read infographic-media" on storage.objects;
create policy "Public read infographic-media"
  on storage.objects for select
  using (bucket_id = 'infographic-media');

commit;
