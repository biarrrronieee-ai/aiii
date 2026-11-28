create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default 'Creator',
  is_suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  slug text not null unique,
  description text not null default '',
  genre text not null default 'Fantasy',
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  chapter_number integer not null check (chapter_number > 0),
  title text not null default 'Untitled chapter' check (char_length(title) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, chapter_number)
);

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  dialogue text not null default '' check (char_length(dialogue) <= 12000),
  artwork_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(chapter_id, page_number)
);

create table public.page_notes (
  page_id uuid primary key references public.pages(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  script text not null default '' check (char_length(script) <= 20000),
  updated_at timestamptz not null default now()
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  target_type text not null,
  target_id text,
  created_at timestamptz not null default now()
);

create index projects_owner_updated_idx on public.projects(owner_id, updated_at desc);
create index chapters_project_number_idx on public.chapters(project_id, chapter_number);
create index pages_chapter_number_idx on public.pages(chapter_id, page_number);
create index page_notes_owner_idx on public.page_notes(owner_id);
create index audit_events_created_idx on public.audit_events(created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
$$;

create or replace function public.admin_overview()
returns json
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  return json_build_object(
    'users', (select count(*) from public.profiles),
    'projects', (select count(*) from public.projects),
    'chapters', (select count(*) from public.chapters),
    'published', (select count(*) from public.chapters where status = 'published')
  );
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger projects_touch_updated_at before update on public.projects
for each row execute function public.touch_updated_at();
create trigger chapters_touch_updated_at before update on public.chapters
for each row execute function public.touch_updated_at();
create trigger pages_touch_updated_at before update on public.pages
for each row execute function public.touch_updated_at();

create or replace function public.create_page_notes()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.page_notes(page_id, owner_id)
  select new.id, p.owner_id
  from public.chapters c join public.projects p on p.id = c.project_id
  where c.id = new.chapter_id;
  return new;
end;
$$;

create trigger pages_create_notes after insert on public.pages
for each row execute function public.create_page_notes();

create or replace function public.validate_artwork_path()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  project_owner uuid;
  target_project uuid;
begin
  if new.artwork_path is not distinct from old.artwork_path or new.artwork_path is null then
    return new;
  end if;
  select p.owner_id, p.id into project_owner, target_project
  from public.chapters c join public.projects p on p.id = c.project_id
  where c.id = new.chapter_id;
  if new.artwork_path <> (project_owner::text || '/' || target_project::text || '/' || new.id::text || '.png') then
    raise exception 'Artwork path is not valid for this page';
  end if;
  return new;
end;
$$;

create trigger pages_validate_artwork_path before update of artwork_path on public.pages
for each row execute function public.validate_artwork_path();

create or replace function public.save_page_text(target_page_id uuid, target_script text, target_dialogue text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  page_owner uuid;
begin
  if char_length(target_script) > 20000 or char_length(target_dialogue) > 12000 then
    raise exception 'Text exceeds the allowed length';
  end if;
  select p.owner_id into page_owner
  from public.pages pg
  join public.chapters c on c.id = pg.chapter_id
  join public.projects p on p.id = c.project_id
  join public.profiles pr on pr.id = p.owner_id and not pr.is_suspended
  where pg.id = target_page_id;
  if page_owner is null or page_owner <> auth.uid() then
    raise exception 'Not authorized';
  end if;
  update public.page_notes set script = target_script, updated_at = now() where page_id = target_page_id and owner_id = page_owner;
  update public.pages set dialogue = target_dialogue where id = target_page_id;
  return true;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles(id, email, display_name)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), 'Creator'));
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.create_profile_for_new_user();

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() = old.id and not public.is_admin() then
    if new.is_suspended is distinct from old.is_suspended
      or new.email is distinct from old.email
      or new.created_at is distinct from old.created_at then
      raise exception 'Profile field cannot be changed';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_protect_fields before update on public.profiles
for each row execute function public.protect_profile_fields();

create or replace function public.sync_project_publication()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_project_id uuid;
begin
  if tg_op = 'DELETE' then
    target_project_id = old.project_id;
  else
    target_project_id = new.project_id;
  end if;
  update public.projects
  set status = case when exists (
    select 1 from public.chapters where project_id = target_project_id and status = 'published'
  ) then 'published' else 'draft' end
  where id = target_project_id;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger chapters_sync_project_status after insert or update of status or delete on public.chapters
for each row execute function public.sync_project_publication();

create or replace function public.record_chapter_publication()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status is distinct from old.status then
    insert into public.audit_events(actor_id, event_type, target_type, target_id)
    select coalesce(auth.uid(), p.owner_id), case when new.status = 'published' then 'chapter.published' else 'chapter.unpublished' end,
      'chapter', new.id::text
    from public.projects p where p.id = new.project_id;
  end if;
  return new;
end;
$$;

create trigger chapters_audit_publication after update of status on public.chapters
for each row execute function public.record_chapter_publication();

create or replace function public.limit_chapter_publication_rate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recent_publications integer;
begin
  if new.status = 'published' and old.status is distinct from new.status and auth.uid() is not null then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
    select count(*) into recent_publications
    from public.audit_events
    where actor_id = auth.uid()
      and event_type = 'chapter.published'
      and created_at > now() - interval '10 minutes';
    if recent_publications >= 10 then
      raise exception 'Publishing limit reached. Please try again in a few minutes.';
    end if;
  end if;
  return new;
end;
$$;

create trigger chapters_limit_publish before update of status on public.chapters
for each row execute function public.limit_chapter_publication_rate();

create or replace function public.record_project_creation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_events(actor_id, event_type, target_type, target_id)
  values (new.owner_id, 'project.created', 'project', new.id::text);
  return new;
end;
$$;

create trigger projects_audit_creation after insert on public.projects
for each row execute function public.record_project_creation();

create or replace function public.record_suspension_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.is_suspended is distinct from old.is_suspended then
    insert into public.audit_events(actor_id, event_type, target_type, target_id)
    values (auth.uid(), case when new.is_suspended then 'account.suspended' else 'account.reactivated' end, 'account', new.id::text);
  end if;
  return new;
end;
$$;

create trigger profiles_audit_suspension after update of is_suspended on public.profiles
for each row execute function public.record_suspension_change();

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.chapters enable row level security;
alter table public.pages enable row level security;
alter table public.page_notes enable row level security;
alter table public.audit_events enable row level security;

create policy "Profiles are visible to their owner and admins"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
create policy "Users can update their profile"
on public.profiles for update to authenticated
using ((id = auth.uid() and not is_suspended) or public.is_admin())
with check (id = auth.uid() or public.is_admin());
create policy "Admins can view activity"
on public.audit_events for select to authenticated
using (public.is_admin());
create policy "Creators can read their private page notes"
on public.page_notes for select to authenticated
using (
  owner_id = auth.uid()
  and exists (select 1 from public.profiles pr where pr.id = auth.uid() and not pr.is_suspended)
);
create policy "Creators can create their private page notes"
on public.page_notes for insert to authenticated
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.pages pg join public.chapters c on c.id = pg.chapter_id
    join public.projects p on p.id = c.project_id
    where pg.id = page_id and p.owner_id = auth.uid()
  )
);
create policy "Creators can update their private page notes"
on public.page_notes for update to authenticated
using (owner_id = auth.uid() and exists (select 1 from public.profiles pr where pr.id = auth.uid() and not pr.is_suspended))
with check (owner_id = auth.uid());
create policy "Creators can delete their private page notes"
on public.page_notes for delete to authenticated
using (owner_id = auth.uid());

create policy "Project owners manage projects; readers see published projects"
on public.projects for select to anon, authenticated
using (
  (owner_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended))
  or status = 'published'
);
create policy "Active creators create projects"
on public.projects for insert to authenticated
with check (
  owner_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended)
);
create policy "Owners update projects"
on public.projects for update to authenticated
using (owner_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended))
with check (owner_id = auth.uid());
create policy "Owners delete projects"
on public.projects for delete to authenticated
using (owner_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended));

create policy "Chapter owners manage chapters; readers see published chapters"
on public.chapters for select to anon, authenticated
using (
  status = 'published'
  or exists (
    select 1 from public.projects p where p.id = project_id
    and p.owner_id = auth.uid()
    and exists (select 1 from public.profiles pr where pr.id = auth.uid() and not pr.is_suspended)
  )
);
create policy "Owners create chapters"
on public.chapters for insert to authenticated
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));
create policy "Owners update chapters"
on public.chapters for update to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));
create policy "Owners delete chapters"
on public.chapters for delete to authenticated
using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create policy "Page owners manage pages; readers see published pages"
on public.pages for select to anon, authenticated
using (
  exists (select 1 from public.chapters c where c.id = chapter_id and c.status = 'published')
  or exists (
    select 1 from public.chapters c join public.projects p on p.id = c.project_id
    where c.id = chapter_id and p.owner_id = auth.uid()
    and exists (select 1 from public.profiles pr where pr.id = auth.uid() and not pr.is_suspended)
  )
);
create policy "Owners create pages"
on public.pages for insert to authenticated
with check (exists (select 1 from public.chapters c join public.projects p on p.id = c.project_id where c.id = chapter_id and p.owner_id = auth.uid()));
create policy "Owners update pages"
on public.pages for update to authenticated
using (exists (select 1 from public.chapters c join public.projects p on p.id = c.project_id where c.id = chapter_id and p.owner_id = auth.uid()))
with check (exists (select 1 from public.chapters c join public.projects p on p.id = c.project_id where c.id = chapter_id and p.owner_id = auth.uid()));
create policy "Owners delete pages"
on public.pages for delete to authenticated
using (exists (select 1 from public.chapters c join public.projects p on p.id = c.project_id where c.id = chapter_id and p.owner_id = auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('artwork', 'artwork', false, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = excluded.allowed_mime_types;

create policy "Owners and published readers can view artwork"
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'artwork'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (
      select 1 from public.pages pg
      join public.chapters ch on ch.id = pg.chapter_id
      where pg.artwork_path = name and ch.status = 'published'
    )
  )
);
create policy "Active owners upload artwork"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'artwork'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended)
);
create policy "Owners update artwork"
on storage.objects for update to authenticated
using (
  bucket_id = 'artwork'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended)
)
with check (
  bucket_id = 'artwork'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended)
);
create policy "Owners delete artwork"
on storage.objects for delete to authenticated
using (
  bucket_id = 'artwork'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.profiles p where p.id = auth.uid() and not p.is_suspended)
);
