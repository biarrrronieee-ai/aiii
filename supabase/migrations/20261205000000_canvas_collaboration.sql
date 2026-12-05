create table public.layers (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages(id) on delete cascade,
  layer_key text not null,
  name text not null check (char_length(name) between 1 and 120),
  position integer not null default 0,
  document jsonb not null default '{}'::jsonb,
  locked_by uuid references public.profiles(id) on delete set null,
  locked_at timestamptz,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (page_id, layer_key),
  check ((locked_by is null) = (locked_at is null))
);

create index layers_page_order_idx on public.layers(page_id, position);

create table public.studio_documents (
  page_id uuid primary key references public.pages(id) on delete cascade,
  document jsonb not null,
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now()
);

create table public.collab_rooms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  share_code text not null unique default encode(gen_random_bytes(18), 'hex'),
  invite_role text not null default 'viewer' check (invite_role in ('artist', 'viewer')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);

create index collab_rooms_project_created_idx on public.collab_rooms(project_id, created_at desc);

create table public.collab_room_members (
  room_id uuid not null references public.collab_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('artist', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index collab_room_members_user_idx on public.collab_room_members(user_id);

alter table public.layers enable row level security;
alter table public.studio_documents enable row level security;
alter table public.collab_rooms enable row level security;
alter table public.collab_room_members enable row level security;

grant select, insert, update, delete on public.layers to authenticated;
grant select, insert, update on public.studio_documents to authenticated;
grant select, insert, update, delete on public.collab_rooms to authenticated;
grant select on public.collab_room_members to authenticated;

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
    ),
    (
      select member.role
      from public.collab_room_members member
      join public.collab_rooms room on room.id = member.room_id
      join public.profiles pr on pr.id = member.user_id and not pr.is_suspended
      where room.project_id = target_project_id
        and room.revoked_at is null
        and member.user_id = auth.uid()
      order by member.role
      limit 1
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
    when 'canvas_edit' then requested_access in ('view', 'canvas')
    when 'artist' then requested_access in ('view', 'canvas')
    when 'viewer' then requested_access = 'view'
    when 'script_only' then requested_access in ('view', 'script')
    else false
  end
$$;

create policy "Project collaborators can read canvas layers"
on public.layers for select to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'view')
  )
);

create policy "Artists can create canvas layers"
on public.layers for insert to authenticated
with check (
  updated_by = auth.uid()
  and exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
);

create policy "Artists can update canvas layers"
on public.layers for update to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
)
with check (
  updated_by = auth.uid()
  and exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
);

create policy "Artists can delete canvas layers"
on public.layers for delete to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
);

create policy "Project collaborators can read studio documents"
on public.studio_documents for select to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'view')
  )
);

create policy "Artists can create studio documents"
on public.studio_documents for insert to authenticated
with check (
  updated_by = auth.uid()
  and exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
);

create policy "Artists can update studio documents"
on public.studio_documents for update to authenticated
using (
  exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
)
with check (
  updated_by = auth.uid()
  and exists (
    select 1 from public.pages pg
    join public.chapters ch on ch.id = pg.chapter_id
    where pg.id = page_id and public.can_edit_project(ch.project_id, 'canvas')
  )
);

create policy "Project owners can view collaboration rooms"
on public.collab_rooms for select to authenticated
using (public.project_access(project_id) = 'owner');

create policy "Project owners manage collaboration rooms"
on public.collab_rooms for all to authenticated
using (public.project_access(project_id) = 'owner')
with check (public.project_access(project_id) = 'owner' and created_by = auth.uid());

create policy "Members can view collaboration membership"
on public.collab_room_members for select to authenticated
using (
  user_id = auth.uid()
  or exists (
    select 1 from public.collab_rooms room
    where room.id = room_id and public.project_access(room.project_id) = 'owner'
  )
);

create or replace function public.accept_collab_room_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_room public.collab_rooms%rowtype;
begin
  if auth.uid() is null or char_length(invite_code) not between 32 and 128 then
    raise exception 'Invalid collaboration invite.';
  end if;

  select * into target_room
  from public.collab_rooms
  where share_code = invite_code
    and revoked_at is null
    and (expires_at is null or expires_at > now());
  if not found then
    raise exception 'This collaboration invite is invalid or expired.';
  end if;

  insert into public.collab_room_members(room_id, user_id, role)
  values (target_room.id, auth.uid(), target_room.invite_role)
  on conflict (room_id, user_id) do update
    set role = excluded.role
    where public.collab_room_members.role <> 'artist';

  return target_room.project_id;
end;
$$;

revoke all on function public.accept_collab_room_invite(text) from public;
grant execute on function public.accept_collab_room_invite(text) to authenticated;

create policy "Project viewers can receive canvas realtime"
on realtime.messages for select to authenticated
using (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^studio-canvas:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and public.can_edit_project(substring((select realtime.topic()) from 15 for 36)::uuid, 'view')
);

create policy "Project artists can send canvas realtime"
on realtime.messages for insert to authenticated
with check (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^studio-canvas:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and case
    when extension = 'presence' then public.can_edit_project(substring((select realtime.topic()) from 15 for 36)::uuid, 'view')
    when extension = 'broadcast' then public.can_edit_project(substring((select realtime.topic()) from 15 for 36)::uuid, 'canvas')
    else false
  end
);
