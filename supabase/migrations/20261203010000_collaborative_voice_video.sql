revoke select on public.pages from public, anon, authenticated;
grant select (id, chapter_id, page_number, artwork_path, created_at, updated_at)
  on public.pages to anon, authenticated;

create or replace function public.get_chapter_dialogue(target_chapter_id uuid)
returns table (page_id uuid, dialogue text)
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select pg.id,
    case
      when (p.status = 'published' and c.status = 'published')
        or public.can_edit_project(p.id, 'script') then pg.dialogue
      else null
    end
  from public.pages pg
  join public.chapters c on c.id = pg.chapter_id
  join public.projects p on p.id = c.project_id
  where c.id = target_chapter_id
    and (
      (p.status = 'published' and c.status = 'published')
      or public.can_edit_project(p.id, 'view')
    )
$$;

revoke all on function public.get_chapter_dialogue(uuid) from public;
grant execute on function public.get_chapter_dialogue(uuid) to anon, authenticated;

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

create policy "Project collaborators can receive call signals"
on realtime.messages for select to authenticated
using (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^project-call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and public.can_edit_project(
    substring((select realtime.topic()) from 14)::uuid,
    'view'
  )
);

create policy "Project collaborators can send call signals"
on realtime.messages for insert to authenticated
with check (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) ~ '^project-call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and public.can_edit_project(
    substring((select realtime.topic()) from 14)::uuid,
    'view'
  )
);
