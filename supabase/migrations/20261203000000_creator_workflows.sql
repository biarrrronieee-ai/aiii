alter table public.chapters
  add column scheduled_at timestamptz;

create index chapters_scheduled_at_idx on public.chapters(scheduled_at)
where scheduled_at is not null and status = 'draft';

create table public.project_collaborators (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('script_only', 'canvas_edit')),
  added_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_collaborators_user_idx on public.project_collaborators(user_id);

create table public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  role text not null check (role in ('script_only', 'canvas_edit')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  check (expires_at > created_at),
  check ((accepted_by is null) = (accepted_at is null))
);

create index project_invites_project_created_idx on public.project_invites(project_id, created_at desc);

create table public.chapter_process_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  image_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 180),
  created_at timestamptz not null default now()
);

create index chapter_process_assets_chapter_idx
  on public.chapter_process_assets(chapter_id, created_at);

alter table public.project_collaborators enable row level security;
alter table public.project_invites enable row level security;
alter table public.chapter_process_assets enable row level security;

grant select, insert, update, delete on public.project_collaborators to authenticated;
grant select, insert, update, delete on public.project_invites to authenticated;
grant select, insert, delete on public.chapter_process_assets to authenticated;
grant select on public.chapter_process_assets to anon;

create or replace function public.project_access(target_project_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (
      select 'owner'::text
      from public.projects p
      join public.profiles pr on pr.id = p.owner_id and not pr.is_suspended
      where p.id = target_project_id and p.owner_id = auth.uid()
    ),
    (
      select pc.role
      from public.project_collaborators pc
      join public.profiles pr on pr.id = pc.user_id and not pr.is_suspended
      where pc.project_id = target_project_id and pc.user_id = auth.uid()
    )
  )
$$;

create or replace function public.can_edit_project(target_project_id uuid, requested_access text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case public.project_access(target_project_id)
    when 'owner' then requested_access in ('view', 'script', 'canvas', 'manage')
    when 'script_only' then requested_access in ('view', 'script')
    when 'canvas_edit' then requested_access in ('view', 'canvas')
    else false
  end
$$;

revoke all on function public.project_access(uuid) from public;
revoke all on function public.can_edit_project(uuid, text) from public;
grant execute on function public.project_access(uuid) to authenticated;
grant execute on function public.can_edit_project(uuid, text) to authenticated;

create policy "Project collaborators can view their projects"
on public.projects for select to authenticated
using (public.project_access(id) is not null);

create policy "Project collaborators can view chapters"
on public.chapters for select to authenticated
using (public.can_edit_project(project_id, 'view'));

create policy "Project collaborators can view pages"
on public.pages for select to authenticated
using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and public.can_edit_project(c.project_id, 'view')
  )
);

create policy "Script collaborators can read private notes"
on public.page_notes for select to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters c on c.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(c.project_id, 'script')
  )
);

create policy "Script collaborators can update page notes"
on public.page_notes for update to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters c on c.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(c.project_id, 'script')
  )
)
with check (
  exists (
    select 1 from public.pages pg
    join public.chapters c on c.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(c.project_id, 'script')
  )
);

create policy "Canvas collaborators can update page artwork"
on public.pages for update to authenticated
using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and public.can_edit_project(c.project_id, 'canvas')
  )
)
with check (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and public.can_edit_project(c.project_id, 'canvas')
  )
);

create policy "Project owners can view collaborators"
on public.project_collaborators for select to authenticated
using (public.project_access(project_id) = 'owner' or user_id = auth.uid());

create policy "Project owners can create collaborators"
on public.project_collaborators for insert to authenticated
with check (
  public.project_access(project_id) = 'owner'
  and added_by = auth.uid()
  and user_id <> auth.uid()
);

create policy "Project owners can update collaborators"
on public.project_collaborators for update to authenticated
using (public.project_access(project_id) = 'owner')
with check (public.project_access(project_id) = 'owner');

create policy "Project owners can remove collaborators"
on public.project_collaborators for delete to authenticated
using (public.project_access(project_id) = 'owner');

create policy "Project owners can view invite links"
on public.project_invites for select to authenticated
using (public.project_access(project_id) = 'owner');

create policy "Project owners can create invite links"
on public.project_invites for insert to authenticated
with check (
  public.project_access(project_id) = 'owner'
  and created_by = auth.uid()
  and expires_at > now()
);

create policy "Owners can view their process assets"
on public.chapter_process_assets for select to authenticated
using (
  owner_id = auth.uid()
  or exists (
    select 1 from public.chapters c
    join public.projects p on p.id = c.project_id
    where c.id = chapter_id and c.status = 'published' and p.status = 'published'
  )
);

create policy "Project owners can add process assets"
on public.chapter_process_assets for insert to authenticated
with check (
  owner_id = auth.uid()
  and exists (
    select 1 from public.chapters c
    join public.projects p on p.id = c.project_id
    where c.id = chapter_process_assets.chapter_id
      and c.project_id = chapter_process_assets.project_id
      and p.owner_id = auth.uid()
  )
  and image_path like (auth.uid()::text || '/' || chapter_process_assets.project_id::text || '/process/%')
);

create policy "Project owners can remove process assets"
on public.chapter_process_assets for delete to authenticated
using (owner_id = auth.uid());

create or replace function public.accept_project_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  invite public.project_invites%rowtype;
  target_owner uuid;
begin
  if auth.uid() is null or char_length(invite_token) not between 32 and 128 then
    raise exception 'Invalid or expired invitation';
  end if;

  select * into invite
  from public.project_invites
  where token_hash = encode(digest(invite_token, 'sha256'), 'hex')
    and accepted_at is null
    and expires_at > now()
  for update;
  if not found then
    raise exception 'Invalid or expired invitation';
  end if;

  select owner_id into target_owner
  from public.projects
  where id = invite.project_id;
  if target_owner is null or target_owner = auth.uid() or not exists (
    select 1 from public.profiles where id = auth.uid() and not is_suspended
  ) then
    raise exception 'This invitation cannot be accepted by this account';
  end if;

  insert into public.project_collaborators(project_id, user_id, role, added_by)
  values (invite.project_id, auth.uid(), invite.role, invite.created_by)
  on conflict (project_id, user_id)
  do update set role = excluded.role, added_by = excluded.added_by;

  update public.project_invites
  set accepted_by = auth.uid(), accepted_at = now()
  where id = invite.id;
  return invite.project_id;
end;
$$;

revoke all on function public.accept_project_invite(text) from public;
grant execute on function public.accept_project_invite(text) to authenticated;

create or replace function public.save_page_text(target_page_id uuid, target_script text, target_dialogue text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_project_id uuid;
begin
  if char_length(target_script) > 20000 or char_length(target_dialogue) > 12000 then
    raise exception 'Text exceeds the allowed length';
  end if;
  select c.project_id into target_project_id
  from public.pages pg
  join public.chapters c on c.id = pg.chapter_id
  where pg.id = target_page_id;
  if target_project_id is null or not public.can_edit_project(target_project_id, 'script') then
    raise exception 'Not authorized';
  end if;
  update public.page_notes
  set script = target_script, updated_at = now()
  where page_id = target_page_id;
  update public.pages set dialogue = target_dialogue where id = target_page_id;
  return true;
end;
$$;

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
  if not public.can_edit_project(target_project, 'canvas')
    or new.artwork_path not in (
      project_owner::text || '/' || target_project::text || '/' || new.id::text || '.png',
      auth.uid()::text || '/' || target_project::text || '/' || new.id::text || '.png'
    ) then
    raise exception 'Artwork path is not valid for this page';
  end if;
  return new;
end;
$$;

create or replace function public.guard_project_collaborator_page_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_project_id uuid;
  access_role text;
begin
  select project_id into target_project_id
  from public.chapters
  where id = old.chapter_id;
  access_role := public.project_access(target_project_id);
  if access_role = 'owner' then
    return new;
  end if;
  if access_role = 'script_only'
    and new.chapter_id is not distinct from old.chapter_id
    and new.page_number is not distinct from old.page_number
    and new.artwork_path is not distinct from old.artwork_path
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  if access_role = 'canvas_edit'
    and new.chapter_id is not distinct from old.chapter_id
    and new.page_number is not distinct from old.page_number
    and new.dialogue is not distinct from old.dialogue
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  raise exception 'Not authorized to edit this page';
end;
$$;

create trigger pages_guard_project_collaborator_update
before update on public.pages
for each row execute function public.guard_project_collaborator_page_update();

create or replace function public.guard_project_collaborator_note_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_project_id uuid;
  access_role text;
begin
  select c.project_id into target_project_id
  from public.pages pg
  join public.chapters c on c.id = pg.chapter_id
  where pg.id = old.page_id;
  access_role := public.project_access(target_project_id);
  if access_role = 'owner' then
    return new;
  end if;
  if access_role = 'script_only'
    and new.page_id is not distinct from old.page_id
    and new.owner_id is not distinct from old.owner_id
    and new.created_at is not distinct from old.created_at then
    return new;
  end if;
  raise exception 'Not authorized to edit this script';
end;
$$;

create trigger page_notes_guard_project_collaborator_update
before update on public.page_notes
for each row execute function public.guard_project_collaborator_note_update();

create or replace function public.schedule_chapter_releases(
  target_project_id uuid,
  target_chapter_ids uuid[],
  first_release timestamptz
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  chapter_count integer;
  updated_count integer;
begin
  chapter_count := coalesce(cardinality(target_chapter_ids), 0);
  if chapter_count < 1 or chapter_count > 5
    or first_release < now() + interval '10 minutes'
    or first_release > now() + interval '1 year' then
    raise exception 'Choose one to five chapters and a release time between 10 minutes and one year from now';
  end if;
  if not public.can_edit_project(target_project_id, 'manage') then
    raise exception 'Not authorized';
  end if;
  if (select count(distinct chapter_id) from unnest(target_chapter_ids) as selected(chapter_id)) <> chapter_count then
    raise exception 'Choose each chapter only once';
  end if;
  if exists (
    select 1
    from unnest(target_chapter_ids) as selected(chapter_id)
    left join public.chapters c on c.id = selected.chapter_id
    where c.id is null or c.project_id <> target_project_id or c.status <> 'draft'
  ) then
    raise exception 'Only draft chapters in this project can be scheduled';
  end if;

  with selected as (
    select chapter_id, release_order
    from unnest(target_chapter_ids) with ordinality as item(chapter_id, release_order)
  )
  update public.chapters c
  set scheduled_at = first_release + (selected.release_order - 1) * interval '7 days'
  from selected
  where c.id = selected.chapter_id and c.project_id = target_project_id and c.status = 'draft';
  get diagnostics updated_count = row_count;
  if updated_count <> chapter_count then
    raise exception 'Unable to schedule all selected chapters';
  end if;
  return updated_count;
end;
$$;

revoke all on function public.schedule_chapter_releases(uuid, uuid[], timestamptz) from public;
grant execute on function public.schedule_chapter_releases(uuid, uuid[], timestamptz) to authenticated;

create or replace function public.publish_due_chapters()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  published_count integer;
begin
  with due as (
    select c.id
    from public.chapters c
    join public.projects p on p.id = c.project_id
    join public.profiles pr on pr.id = p.owner_id and not pr.is_suspended
    where c.status = 'draft' and c.scheduled_at <= now()
    order by c.scheduled_at
    limit 100
    for update of c skip locked
  ), released as (
    update public.chapters c
    set status = 'published', published_at = now(), scheduled_at = null
    from due
    where c.id = due.id
    returning c.id
  )
  select count(*) into published_count from released;
  return published_count;
end;
$$;

revoke all on function public.publish_due_chapters() from public, anon, authenticated;
grant execute on function public.publish_due_chapters() to service_role;

create policy "Readers can view process assets for published chapters"
on public.chapter_process_assets for select to anon, authenticated
using (
  exists (
    select 1 from public.chapters c
    join public.projects p on p.id = c.project_id
    where c.id = chapter_id and c.status = 'published' and p.status = 'published'
  )
);

create policy "Readers can view published process artwork"
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'artwork'
  and exists (
    select 1 from public.chapter_process_assets asset
    join public.chapters c on c.id = asset.chapter_id
    join public.projects p on p.id = asset.project_id
    where asset.image_path = name and c.status = 'published' and p.status = 'published'
  )
);

create policy "Collaborators can view project artwork"
on storage.objects for select to authenticated
using (
  bucket_id = 'artwork'
  and exists (
    select 1 from public.pages pg
    join public.chapters c on c.id = pg.chapter_id
    where pg.artwork_path = name
      and public.can_edit_project(c.project_id, 'view')
  )
);

