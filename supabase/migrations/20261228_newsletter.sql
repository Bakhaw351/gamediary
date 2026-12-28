-- Monthly newsletter (Brevo): consent + send log.
-- Run once in the Supabase SQL editor. Safe to re-run.

-- ── 1. Consent: one private row per member ──────────────────────────────────
create table if not exists public.newsletter_consent (
  user_id         uuid primary key references auth.users(id) on delete cascade,
  opted_in        boolean not null default false,
  consented_at    timestamptz,          -- date of the (latest) "yes", set by the server
  withdrawn_at    timestamptz,          -- date of the (latest) "no" after a yes
  source          text not null default 'profile'
                  check (source in ('signup', 'oauth', 'banner', 'profile', 'unsubscribe')),
  consent_version text not null default 'v1',
  banner_seen_at  timestamptz,
  updated_at      timestamptz not null default now()
);

alter table public.newsletter_consent enable row level security;

drop policy if exists "newsletter_consent own select" on public.newsletter_consent;
drop policy if exists "newsletter_consent own insert" on public.newsletter_consent;
drop policy if exists "newsletter_consent own update" on public.newsletter_consent;
create policy "newsletter_consent own select" on public.newsletter_consent
  for select to authenticated using (auth.uid() = user_id);
create policy "newsletter_consent own insert" on public.newsletter_consent
  for insert to authenticated with check (auth.uid() = user_id);
create policy "newsletter_consent own update" on public.newsletter_consent
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.newsletter_consent from anon;
grant select, insert, update on public.newsletter_consent to authenticated;

-- Dates are always set here, from the database clock: a client cannot backdate a consent.
create or replace function public.newsletter_consent_stamp()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.consented_at := case when new.opted_in then now() else null end;
    new.withdrawn_at := null;
    new.banner_seen_at := case when new.banner_seen_at is not null then now() else null end;
  else
    if new.opted_in and not old.opted_in then
      new.consented_at := now();
      new.withdrawn_at := null;
    elsif not new.opted_in and old.opted_in then
      new.consented_at := old.consented_at;   -- kept as proof of the earlier consent
      new.withdrawn_at := now();
    else
      new.consented_at := old.consented_at;
      new.withdrawn_at := old.withdrawn_at;
    end if;
    new.banner_seen_at := coalesce(old.banner_seen_at,
                                   case when new.banner_seen_at is not null then now() end);
  end if;
  return new;
end $$;

drop trigger if exists newsletter_consent_stamp on public.newsletter_consent;
create trigger newsletter_consent_stamp
  before insert or update on public.newsletter_consent
  for each row execute function public.newsletter_consent_stamp();

-- E-mail sign-ups send their choice in the account metadata (the person is not signed in
-- until they confirm), so record it as soon as the account exists. Never blocks a sign-up.
create or replace function public.newsletter_on_signup()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.raw_user_meta_data ? 'newsletter_opt_in' then
    insert into public.newsletter_consent (user_id, opted_in, source, consent_version, banner_seen_at)
    values (new.id,
            coalesce((new.raw_user_meta_data->>'newsletter_opt_in')::boolean, false),
            'signup',
            left(coalesce(new.raw_user_meta_data->>'newsletter_version', 'v1'), 16),
            now())
    on conflict (user_id) do nothing;
  end if;
  return new;
exception when others then
  return new;
end $$;

drop trigger if exists newsletter_on_signup on auth.users;
create trigger newsletter_on_signup
  after insert on auth.users
  for each row execute function public.newsletter_on_signup();

-- ── 2. Send log: one row per member and per month, never two ────────────────
create table if not exists public.newsletter_sends (
  user_id    uuid not null references auth.users(id) on delete cascade,
  campaign   text not null check (campaign ~ '^\d{4}-\d{2}$'),
  status     text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  claimed_at timestamptz not null default now(),
  sent_at    timestamptz,
  message_id text,
  primary key (user_id, campaign)
);
create index if not exists newsletter_sends_claimed_at on public.newsletter_sends (claimed_at);

alter table public.newsletter_sends enable row level security;   -- no policy: server only
revoke all on public.newsletter_sends from anon, authenticated;

-- ── 3. Server-only helpers (service role) ───────────────────────────────────
-- Members who said yes before p_before, have a confirmed address and no row this month.
create or replace function public.newsletter_recipients(p_campaign text, p_before timestamptz, p_limit int)
returns table (user_id uuid, email text, username text)
language sql stable security definer set search_path = public, auth as $$
  select c.user_id, u.email::text, p.username
  from public.newsletter_consent c
  join auth.users u on u.id = c.user_id
  left join public.profiles p on p.id = c.user_id
  where c.opted_in
    and c.consented_at < p_before
    and u.email is not null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < now())
    and not exists (select 1 from public.newsletter_sends s
                    where s.user_id = c.user_id and s.campaign = p_campaign)
  order by c.consented_at, c.user_id
  limit greatest(p_limit, 0);
$$;

create or replace function public.newsletter_recipient_count(p_campaign text, p_before timestamptz)
returns bigint language sql stable security definer set search_path = public, auth as $$
  select count(*) from public.newsletter_recipients(p_campaign, p_before, 1000000);
$$;

-- Test mode: the account behind the test address, to build the test mail with its own data.
create or replace function public.newsletter_user_by_email(p_email text)
returns table (user_id uuid, email text, username text)
language sql stable security definer set search_path = public, auth as $$
  select u.id, u.email::text, p.username
  from auth.users u left join public.profiles p on p.id = u.id
  where lower(u.email) = lower(p_email)
  limit 1;
$$;

revoke execute on function public.newsletter_recipients(text, timestamptz, int) from public, anon, authenticated;
revoke execute on function public.newsletter_recipient_count(text, timestamptz) from public, anon, authenticated;
revoke execute on function public.newsletter_user_by_email(text) from public, anon, authenticated;
grant execute on function public.newsletter_recipients(text, timestamptz, int) to service_role;
grant execute on function public.newsletter_recipient_count(text, timestamptz) to service_role;
grant execute on function public.newsletter_user_by_email(text) to service_role;
