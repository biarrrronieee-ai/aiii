create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in (
    'Account access',
    'Creator tools',
    'Publishing',
    'Reader experience',
    'Safety or reporting',
    'Other'
  )),
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 10 and 5000),
  reply text not null default '' check (char_length(reply) <= 5000),
  status text not null default 'open' check (status in ('open', 'answered')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

create index support_requests_user_created_idx on public.support_requests(user_id, created_at desc);
create index support_requests_open_created_idx on public.support_requests(created_at desc) where status = 'open';

alter table public.support_requests enable row level security;

create policy "Users can view their support requests"
on public.support_requests for select to authenticated
using (user_id = auth.uid() or public.is_admin());

create policy "Users can submit support requests"
on public.support_requests for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'open'
  and reply = ''
  and answered_at is null
);

create policy "Admins can reply to support requests"
on public.support_requests for update to authenticated
using (public.is_admin())
with check (public.is_admin());
