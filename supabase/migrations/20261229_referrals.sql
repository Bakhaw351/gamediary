-- Invitations ("parrainage"): who joined through whose link. No reward attached.
-- Run once in the Supabase SQL editor. Safe to re-run.

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users(id) on delete cascade,   -- one inviter per member, at most
  referrer_id uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer on public.referrals (referrer_id);

alter table public.referrals enable row level security;   -- no policy: only the functions below touch it
revoke all on public.referrals from anon, authenticated;

-- Called by a newly signed-in member with the pseudo from the invite link.
-- Only counts for accounts created in the last 2 days, never for oneself, never twice.
create or replace function public.referral_claim(p_ref text)
returns boolean language plpgsql security definer set search_path = public, auth as $$
declare
  v_me uuid := auth.uid();
  v_created timestamptz;
  v_ref uuid;
begin
  if v_me is null or p_ref is null or length(p_ref) = 0 then return false; end if;
  select created_at into v_created from auth.users where id = v_me;
  if v_created is null or v_created < now() - interval '2 days' then return false; end if;
  select id into v_ref from public.profiles where lower(username) = lower(left(p_ref, 50)) limit 1;
  if v_ref is null or v_ref = v_me then return false; end if;
  insert into public.referrals (referred_id, referrer_id) values (v_me, v_ref)
  on conflict (referred_id) do nothing;
  return found;
end $$;

-- How many confirmed members joined through my link (my own count only).
create or replace function public.referral_count()
returns integer language sql stable security definer set search_path = public, auth as $$
  select count(*)::int
  from public.referrals r join auth.users u on u.id = r.referred_id
  where r.referrer_id = auth.uid() and u.email_confirmed_at is not null;
$$;

revoke execute on function public.referral_claim(text) from public, anon;
revoke execute on function public.referral_count() from public, anon;
grant execute on function public.referral_claim(text) to authenticated;
grant execute on function public.referral_count() to authenticated;

notify pgrst, 'reload schema';
