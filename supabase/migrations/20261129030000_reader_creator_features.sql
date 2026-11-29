alter table public.creator_profiles
  add column bio text not null default '' check (char_length(bio) <= 500),
  add column avatar_url text check (avatar_url is null or avatar_url ~ '^https://');

create policy "Creators can update their public profile"
on public.creator_profiles for update to authenticated
using (
  id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_suspended
  )
)
with check (id = auth.uid());

create or replace function public.update_creator_profile(
  new_display_name text,
  new_bio text,
  new_avatar_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null
    or char_length(trim(new_display_name)) not between 2 and 60
    or char_length(new_bio) > 500
    or (new_avatar_url is not null and new_avatar_url !~ '^https://') then
    raise exception 'Invalid creator profile details';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_suspended
  ) then
    raise exception 'Not authorized';
  end if;
  update public.profiles set display_name = trim(new_display_name) where id = auth.uid();
  update public.creator_profiles
  set bio = new_bio, avatar_url = new_avatar_url, updated_at = now()
  where id = auth.uid();
end;
$$;

revoke all on function public.update_creator_profile(text, text, text) from public;
grant execute on function public.update_creator_profile(text, text, text) to authenticated;

create table public.project_bookmarks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create table public.reading_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

create index reading_progress_user_updated_idx on public.reading_progress(user_id, updated_at desc);
create index project_bookmarks_project_idx on public.project_bookmarks(project_id);

alter table public.project_bookmarks enable row level security;
alter table public.reading_progress enable row level security;

create policy "Readers can view their bookmarks"
on public.project_bookmarks for select to authenticated
using (user_id = auth.uid());

create policy "Readers can bookmark published projects"
on public.project_bookmarks for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.projects p
    where p.id = project_id and p.status = 'published'
  )
);

create policy "Readers can remove their bookmarks"
on public.project_bookmarks for delete to authenticated
using (user_id = auth.uid());

create policy "Readers can view their progress"
on public.reading_progress for select to authenticated
using (user_id = auth.uid());

create policy "Readers can save progress on published chapters"
on public.reading_progress for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.chapters c
    join public.projects p on p.id = c.project_id
    where c.id = chapter_id
      and c.project_id = reading_progress.project_id
      and c.status = 'published'
      and p.status = 'published'
      and exists (
        select 1 from public.pages pg
        where pg.chapter_id = c.id and pg.page_number = reading_progress.page_number
      )
  )
);

create policy "Readers can update their progress"
on public.reading_progress for update to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.chapters c
    join public.projects p on p.id = c.project_id
    where c.id = chapter_id
      and c.project_id = reading_progress.project_id
      and c.status = 'published'
      and p.status = 'published'
      and exists (
        select 1 from public.pages pg
        where pg.chapter_id = c.id and pg.page_number = reading_progress.page_number
      )
  )
);

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index user_blocks_blocked_idx on public.user_blocks(blocked_id);
alter table public.user_blocks enable row level security;

create or replace function public.guard_creator_connection_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or new.requested_by <> auth.uid() then
    raise exception 'Only the requesting creator can create a connection request';
  end if;
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = new.user_low and b.blocked_id = new.user_high)
       or (b.blocker_id = new.user_high and b.blocked_id = new.user_low)
  ) then
    raise exception 'A connection request cannot be sent between blocked creators';
  end if;
  if (
    select count(*)
    from public.profiles p
    where p.id in (new.user_low, new.user_high)
      and not p.is_suspended
  ) <> 2 then
    raise exception 'Both creators must be active to connect';
  end if;
  return new;
end;
$$;

create or replace function public.guard_active_direct_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or new.sender_id <> auth.uid() then
    raise exception 'Only the sender can create a direct message';
  end if;
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = new.sender_id and b.blocked_id = new.recipient_id)
       or (b.blocker_id = new.recipient_id and b.blocked_id = new.sender_id)
  ) then
    raise exception 'Messages are disabled between blocked creators';
  end if;
  if (
    select count(*)
    from public.profiles p
    where p.id in (new.sender_id, new.recipient_id)
      and not p.is_suspended
  ) <> 2 then
    raise exception 'Both creators must be active to message';
  end if;
  return new;
end;
$$;

create or replace function public.guard_creator_connection_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_recipient uuid;
begin
  if new.user_low is distinct from old.user_low
    or new.user_high is distinct from old.user_high
    or new.requested_by is distinct from old.requested_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Connection request identity cannot be changed';
  end if;

  if exists (
    select 1 from public.user_blocks b
    where ((b.blocker_id = old.user_low and b.blocked_id = old.user_high)
        or (b.blocker_id = old.user_high and b.blocked_id = old.user_low))
      and ((old.status = 'pending' and new.status = 'accepted')
        or (old.status = 'declined' and new.status = 'pending'))
  ) then
    raise exception 'Connection requests are disabled between blocked creators';
  end if;

  request_recipient := case when old.requested_by = old.user_low then old.user_high else old.user_low end;
  if old.status = 'pending'
    and new.status in ('accepted', 'declined')
    and auth.uid() = request_recipient then
    new.updated_at := now();
    return new;
  end if;
  if old.status = 'declined'
    and new.status = 'pending'
    and auth.uid() = old.requested_by then
    new.updated_at := now();
    return new;
  end if;
  raise exception 'Invalid connection request update';
end;
$$;

create policy "Users can view their blocks"
on public.user_blocks for select to authenticated
using (blocker_id = auth.uid());

create policy "Users can block other creators"
on public.user_blocks for insert to authenticated
with check (blocker_id = auth.uid());

create policy "Users can unblock creators"
on public.user_blocks for delete to authenticated
using (blocker_id = auth.uid());

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'copyright', 'inappropriate', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((reported_user_id is not null) <> (project_id is not null)),
  check (reported_user_id is null or reported_user_id <> reporter_id)
);

create index content_reports_created_idx on public.content_reports(created_at desc);
alter table public.content_reports enable row level security;

create policy "Users can submit content reports"
on public.content_reports for insert to authenticated
with check (
  reporter_id = auth.uid()
  and status = 'open'
  and reviewed_at is null
  and (
    (reported_user_id is not null and exists (
      select 1 from public.projects p
      where p.owner_id = reported_user_id and p.status = 'published'
    ))
    or (project_id is not null and exists (
      select 1 from public.projects p
      where p.id = project_id and p.status = 'published'
    ))
  )
);

create policy "Admins can review content reports"
on public.content_reports for select to authenticated
using (public.is_admin());

create policy "Admins can update content report status"
on public.content_reports for update to authenticated
using (public.is_admin())
with check (public.is_admin());
