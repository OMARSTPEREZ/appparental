-- Run once in the Kibbo Supabase project after deploying QR 3 clients.
begin;
create schema if not exists kibbo_private;
revoke all on schema kibbo_private from public, anon, authenticated;
create table if not exists kibbo_private.pairing_codes (
  code text primary key check (code ~ '^[0-9]{8}$'),
  expires_at timestamptz not null
);
create or replace function kibbo_private.check_pairing_code()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  issued timestamptz;
  current_time_at_db timestamptz := clock_timestamp();
begin
  if tg_op = 'UPDATE' then
    if old.pairing_token is not distinct from new.pairing_token then return new; end if;
    if new.pairing_token is null and old.pairing_token is not null then
      if old.pairing_token !~ '^K3_[0-9]{13}_[0-9]{8}_[a-f0-9-]{36}$'
         or to_timestamp(split_part(old.pairing_token,'_',2)::bigint / 1000.0) + interval '60 seconds' <= current_time_at_db then
        raise exception 'PAIRING_EXPIRED';
      end if;
      return new;
    end if;
  end if;
  if new.pairing_token is null then return new; end if;
  if auth.uid() is null or auth.uid()::text is distinct from new.parent_id then
    raise exception 'Invalid pairing owner' using errcode='42501';
  end if;
  if new.pairing_token !~ '^K3_[0-9]{13}_[0-9]{8}_[a-f0-9-]{36}$' then raise exception 'Invalid pairing format'; end if;
  issued := to_timestamp(split_part(new.pairing_token,'_',2)::bigint / 1000.0);
  if issued > current_time_at_db or issued + interval '60 seconds' <= current_time_at_db then
    raise exception 'PAIRING_EXPIRED';
  end if;
  delete from kibbo_private.pairing_codes where expires_at <= current_time_at_db;
  insert into kibbo_private.pairing_codes values (split_part(new.pairing_token,'_',3),issued + interval '60 seconds');
  return new;
end $$;
revoke all on function kibbo_private.check_pairing_code() from public, anon, authenticated;
drop trigger if exists kibbo_pairing_guard on public.children;
create trigger kibbo_pairing_guard before insert or update of pairing_token on public.children
for each row execute function kibbo_private.check_pairing_code();
commit;
