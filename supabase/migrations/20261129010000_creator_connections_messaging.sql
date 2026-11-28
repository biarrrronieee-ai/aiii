create table public.creator_connections (
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(user_low, user_high),
  check (user_low < user_high),
  check (requested_by = user_low or requested_by = user_high)
);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in (
    'project_like',
    'project_comment',
    'connection_request',
    'connection_accepted',
    'direct_message'
  )),
  project_id uuid references public.projects(id) on delete set null,
  connection_low uuid,
  connection_high uuid,
  message_id uuid references public.direct_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (
    (connection_low is null and connection_high is null)
    or (connection_low is not null and connection_high is not null and connection_low < connection_high)
  )
);

create index creator_connections_high_status_idx on public.creator_connections(user_high, status);
create index creator_connections_low_status_idx on public.creator_connections(user_low, status);
create index direct_messages_inbox_idx on public.direct_messages(recipient_id, read_at);
create index direct_messages_sender_idx on public.direct_messages(sender_id, created_at desc);
create index direct_messages_recipient_idx on public.direct_messages(recipient_id, created_at desc);
create index notifications_recipient_created_idx on public.notifications(recipient_id, created_at desc);
create index notifications_unread_idx on public.notifications(recipient_id) where read_at is null;

alter table public.creator_connections enable row level security;
alter table public.direct_messages enable row level security;
alter table public.notifications enable row level security;

create policy "Creators can view their connections"
on public.creator_connections for select to authenticated
using (auth.uid() = user_low or auth.uid() = user_high);

create policy "Active creators can request connections"
on public.creator_connections for insert to authenticated
with check (
  requested_by = auth.uid()
  and status = 'pending'
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_suspended
  )
  and exists (
    select 1 from public.profiles p
    where p.id = case when requested_by = user_low then user_high else user_low end
      and not p.is_suspended
  )
);

create policy "Connection participants can update requests"
on public.creator_connections for update to authenticated
using (auth.uid() = user_low or auth.uid() = user_high)
with check (auth.uid() = user_low or auth.uid() = user_high);

create policy "Connected creators can read messages"
on public.direct_messages for select to authenticated
using (
  (sender_id = auth.uid() or recipient_id = auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_suspended
  )
  and exists (
    select 1 from public.creator_connections c
    where c.user_low = least(sender_id, recipient_id)
      and c.user_high = greatest(sender_id, recipient_id)
      and c.status = 'accepted'
  )
);

create policy "Connected creators can send messages"
on public.direct_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and char_length(body) between 1 and 3000
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and not p.is_suspended
  )
  and exists (
    select 1 from public.profiles p
    where p.id = recipient_id and not p.is_suspended
  )
  and exists (
    select 1 from public.creator_connections c
    where c.user_low = least(sender_id, recipient_id)
      and c.user_high = greatest(sender_id, recipient_id)
      and c.status = 'accepted'
  )
);

create policy "Message recipients can mark messages read"
on public.direct_messages for update to authenticated
using (recipient_id = auth.uid())
with check (recipient_id = auth.uid());

create policy "Creators can read their notifications"
on public.notifications for select to authenticated
using (recipient_id = auth.uid());

create policy "Creators can mark their notifications read"
on public.notifications for update to authenticated
using (recipient_id = auth.uid())
with check (recipient_id = auth.uid());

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

create trigger creator_connections_guard_update before update on public.creator_connections
for each row execute function public.guard_creator_connection_update();

create or replace function public.guard_message_read_update()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
    or new.sender_id is distinct from old.sender_id
    or new.recipient_id is distinct from old.recipient_id
    or new.body is distinct from old.body
    or new.created_at is distinct from old.created_at
    or old.read_at is not null
    or new.read_at is null
    or auth.uid() <> old.recipient_id then
    raise exception 'Only the recipient can mark a message as read';
  end if;
  return new;
end;
$$;

create trigger direct_messages_guard_read before update on public.direct_messages
for each row execute function public.guard_message_read_update();

create or replace function public.guard_notification_read_update()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id
    or new.recipient_id is distinct from old.recipient_id
    or new.actor_id is distinct from old.actor_id
    or new.event_type is distinct from old.event_type
    or new.project_id is distinct from old.project_id
    or new.connection_low is distinct from old.connection_low
    or new.connection_high is distinct from old.connection_high
    or new.message_id is distinct from old.message_id
    or new.created_at is distinct from old.created_at
    or old.read_at is not null
    or new.read_at is null
    or auth.uid() <> old.recipient_id then
    raise exception 'Only the recipient can mark a notification as read';
  end if;
  return new;
end;
$$;

create trigger notifications_guard_read before update on public.notifications
for each row execute function public.guard_notification_read_update();

create or replace function public.notify_project_like()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notifications(recipient_id, actor_id, event_type, project_id)
  select p.owner_id, new.user_id, 'project_like', new.project_id
  from public.projects p
  where p.id = new.project_id and p.owner_id <> new.user_id and p.status = 'published';
  return new;
end;
$$;

create trigger project_likes_notify after insert on public.project_likes
for each row execute function public.notify_project_like();

create or replace function public.notify_project_comment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notifications(recipient_id, actor_id, event_type, project_id)
  select p.owner_id, new.user_id, 'project_comment', new.project_id
  from public.projects p
  where p.id = new.project_id and p.owner_id <> new.user_id and p.status = 'published';
  return new;
end;
$$;

create trigger project_comments_notify after insert on public.project_comments
for each row execute function public.notify_project_comment();

create or replace function public.notify_connection_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_recipient uuid;
begin
  if new.status <> 'pending' then return new; end if;
  target_recipient := case when new.requested_by = new.user_low then new.user_high else new.user_low end;
  insert into public.notifications(recipient_id, actor_id, event_type, connection_low, connection_high)
  values (target_recipient, new.requested_by, 'connection_request', new.user_low, new.user_high);
  return new;
end;
$$;

create trigger creator_connections_notify_insert after insert on public.creator_connections
for each row
when (new.status = 'pending')
execute function public.notify_connection_request();

create trigger creator_connections_notify_resend after update of status on public.creator_connections
for each row
when (new.status = 'pending' and old.status is distinct from new.status)
execute function public.notify_connection_request();

create or replace function public.notify_connection_accepted()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'accepted' and old.status = 'pending' then
    insert into public.notifications(recipient_id, actor_id, event_type, connection_low, connection_high)
    values (new.requested_by, auth.uid(), 'connection_accepted', new.user_low, new.user_high);
  end if;
  return new;
end;
$$;

create trigger creator_connections_notify_accepted after update of status on public.creator_connections
for each row execute function public.notify_connection_accepted();

create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notifications(recipient_id, actor_id, event_type, message_id)
  values (new.recipient_id, new.sender_id, 'direct_message', new.id);
  return new;
end;
$$;

create trigger direct_messages_notify after insert on public.direct_messages
for each row execute function public.notify_direct_message();
