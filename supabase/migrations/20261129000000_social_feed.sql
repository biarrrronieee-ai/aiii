create table public.creator_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null,
  updated_at timestamptz not null default now()
);

insert into public.creator_profiles(id, display_name)
select id, display_name from public.profiles
on conflict (id) do update set display_name = excluded.display_name, updated_at = now();

create or replace function public.sync_creator_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.creator_profiles where id = old.id;
  else
    insert into public.creator_profiles(id, display_name)
    values (new.id, new.display_name)
    on conflict (id) do update
      set display_name = excluded.display_name,
          updated_at = now();
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger sync_creator_profile after insert or update of display_name or delete on public.profiles
for each row execute function public.sync_creator_profile();

create table public.project_likes (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(project_id, user_id)
);

create table public.project_comments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index project_likes_project_idx on public.project_likes(project_id);
create index project_comments_project_created_idx on public.project_comments(project_id, created_at desc);

alter table public.creator_profiles enable row level security;
alter table public.project_likes enable row level security;
alter table public.project_comments enable row level security;

create policy "Creator names are public"
on public.creator_profiles for select to anon, authenticated
using (true);

create policy "Published project likes are public"
on public.project_likes for select to anon, authenticated
using (exists (
  select 1 from public.projects p
  where p.id = project_id and p.status = 'published'
));

create policy "Active users can like published projects"
on public.project_likes for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.projects p
    where p.id = project_id and p.status = 'published'
  )
  and exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid() and not pr.is_suspended
  )
);

create policy "Users can remove their likes"
on public.project_likes for delete to authenticated
using (user_id = auth.uid());

create policy "Published project comments are public"
on public.project_comments for select to anon, authenticated
using (exists (
  select 1 from public.projects p
  where p.id = project_id and p.status = 'published'
));

create policy "Active users can comment on published projects"
on public.project_comments for insert to authenticated
with check (
  user_id = auth.uid()
  and char_length(body) between 1 and 1000
  and exists (
    select 1 from public.projects p
    where p.id = project_id and p.status = 'published'
  )
  and exists (
    select 1 from public.profiles pr
    where pr.id = auth.uid() and not pr.is_suspended
  )
);

create policy "Users can delete their comments"
on public.project_comments for delete to authenticated
using (user_id = auth.uid());
