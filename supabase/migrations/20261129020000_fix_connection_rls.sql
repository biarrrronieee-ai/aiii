drop policy "Active creators can request connections" on public.creator_connections;
create policy "Active creators can request connections"
on public.creator_connections for insert to authenticated
with check (
  requested_by = auth.uid()
  and status = 'pending'
);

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

create trigger creator_connections_guard_insert
before insert on public.creator_connections
for each row execute function public.guard_creator_connection_insert();

drop policy "Connected creators can send messages" on public.direct_messages;
create policy "Connected creators can send messages"
on public.direct_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and char_length(body) between 1 and 3000
  and exists (
    select 1 from public.creator_connections c
    where c.user_low = least(sender_id, recipient_id)
      and c.user_high = greatest(sender_id, recipient_id)
      and c.status = 'accepted'
  )
);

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

create trigger direct_messages_guard_active_insert
before insert on public.direct_messages
for each row execute function public.guard_active_direct_message_insert();
