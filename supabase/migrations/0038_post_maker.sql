-- Post Maker (phase 1): still-image posts made from the Content Studio Brand Card.
-- Additive only: new nullable columns on studio_clients, one new table, one new
-- private bucket. Nothing existing is dropped or rewritten.
begin;

-- Brand Card had no logo / colors / font / contact fields.
alter table public.studio_clients
  add column if not exists logo_path text,
  add column if not exists brand_primary text check (brand_primary ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists brand_background text check (brand_background ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists brand_accent text check (brand_accent ~ '^#[0-9a-fA-F]{6}$'),
  add column if not exists brand_font text,
  add column if not exists contact text;

create table public.studio_designs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.studio_clients(id) on delete cascade,
  title text not null,
  template text not null check (template in ('promo', 'knowledge', 'review')),
  category text not null default 'other' check (category in ('kids_perfume', 'teeth_whitening', 'other')),
  content jsonb not null,           -- PostDoc, see lib/post-maker/types.ts
  status text not null default 'draft' check (status in ('draft', 'approved')),
  acknowledged jsonb,               -- risk warnings the approver accepted
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index studio_designs_client_idx on public.studio_designs (client_id, updated_at desc);

-- Approval belongs to exact content: new rows start as drafts, any content
-- edit sends the row back to draft, and the approver is always the caller.
create function public.studio_designs_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.acknowledged := null;
    new.approved_by := null;
    new.approved_at := null;
    new.created_by := auth.uid();
    return new;
  end if;

  new.client_id := old.client_id;
  new.created_at := old.created_at;
  -- null is allowed through: that is the foreign key's "on delete set null".
  if new.created_by is not null then new.created_by := old.created_by; end if;

  if (new.content, new.template, new.category) is distinct from (old.content, old.template, old.category)
     or new.status = 'draft' then
    new.status := 'draft';
    new.acknowledged := null;
    new.approved_by := null;
    new.approved_at := null;
  elsif old.status = 'draft' then
    new.approved_by := auth.uid();
    new.approved_at := clock_timestamp();
  else
    if new.approved_by is not null then new.approved_by := old.approved_by; end if;
    new.approved_at := old.approved_at;
    new.acknowledged := old.acknowledged;
  end if;
  return new;
end $$;

create trigger studio_designs_guard before insert or update on public.studio_designs
  for each row execute function public.studio_designs_guard();

alter table public.studio_designs enable row level security;
grant select, insert, update, delete on public.studio_designs to authenticated;

create policy studio_designs_read on public.studio_designs for select to authenticated using (true);
create policy studio_designs_write on public.studio_designs for all to authenticated
  using ((select public.current_role()) <> 'viewer')
  with check ((select public.current_role()) <> 'viewer');

-- Path: <user id>/<client id>/<file id>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-maker', 'post-maker', false, 10485760, array['image/png', 'image/jpeg', 'image/webp']);

create policy post_maker_storage_read on storage.objects for select to authenticated
  using (bucket_id = 'post-maker');
create policy post_maker_storage_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-maker' and (select public.current_role()) <> 'viewer'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
