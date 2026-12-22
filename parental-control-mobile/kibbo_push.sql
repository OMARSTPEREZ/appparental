-- Apply only after reviewing the family ownership policies on children, devices and commands.
-- Requires pg_net and an Expo project with push credentials.
begin;
create extension if not exists pg_net;
create schema if not exists kibbo_private;
revoke all on schema kibbo_private from public, anon, authenticated;
create table if not exists kibbo_private.push_devices (
  token text primary key, owner uuid not null references auth.users(id) on delete cascade,
  registered timestamptz not null default now()
);
create table if not exists kibbo_private.sent (
  owner uuid references auth.users(id) on delete cascade, kind text, sent_at timestamptz,
  primary key(owner, kind)
);
create or replace function public.kibbo_register_push(token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or $1 is null or length($1)>256 or $1 !~ '^Expo(nent)?PushToken\[[a-zA-Z0-9_-]+\]$' then
    raise exception 'Invalid push registration';
  end if;
  insert into kibbo_private.push_devices values ($1,auth.uid(),now())
    on conflict on constraint push_devices_pkey do update set owner=excluded.owner, registered=now();
end $$;
create or replace function public.kibbo_unregister_push(token text) returns void
language sql security definer set search_path = '' as $$
  delete from kibbo_private.push_devices d where d.owner=auth.uid() and d.token=$1;
$$;
revoke all on function public.kibbo_register_push(text), public.kibbo_unregister_push(text) from public, anon;
grant execute on function public.kibbo_register_push(text), public.kibbo_unregister_push(text) to authenticated;

create or replace function kibbo_private.notify_parent() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  category text;
  msg text;
  previous_level int;
  destination text;
begin
  if tg_table_name='commands' then
    if new.command_type='SOS_ALERT' and new.payload->>'type' is null then
      category:='sos';
      msg:='Se registró un SOS. Revisa Kibbo.';
    elsif new.command_type in ('LOCK','UNLOCK','PAUSE_DEVICE') then
      category:='pause';
      msg:='Se solicitó un cambio de pausa familiar.';
    else return new;
    end if;
  else
    if new.id <> 'battery_' || new.child_id or new.battery_level is null or new.battery_level not between 0 and 20 then return new; end if;
    if tg_op='UPDATE' then previous_level:=old.battery_level; end if;
    if new.battery_level<=3 and coalesce(previous_level,101)>3 then
      category:='critical';
    elsif new.battery_level>3 and coalesce(previous_level,101)>20 then
      category:='low';
    else return new;
    end if;
    msg:=(case when category='critical' then 'Batería crítica (' else 'Batería baja (' end) || new.battery_level || '%). Revisa Kibbo.';
  end if;
  select u.id into recipient from public.children c join auth.users u on u.id::text=c.parent_id
    where c.id=new.child_id and c.pairing_token is null;
  if recipient is null then return new; end if;
  insert into kibbo_private.sent as s values (recipient,category || ':' || new.child_id,now())
    on conflict (owner,kind) do update set sent_at=now()
    where s.sent_at < now() - interval '15 seconds';
  if not found then return new; end if;
  for destination in select d.token from kibbo_private.push_devices d where d.owner=recipient loop
    perform net.http_post(url:='https://exp.host/--/api/v2/push/send',
      headers:='{"Content-Type":"application/json"}'::jsonb,
      body:=jsonb_build_object('to',destination,'title','Kibbo','body',msg,
        'sound','default','channelId','parental-alerts','priority','high','ttl',300,
        'data',jsonb_build_object('kibboRemote',true,'category',category)));
  end loop;
  return new;
exception when others then
  raise warning 'Kibbo push enqueue failed (%)', sqlstate;
  return new;
end $$;
revoke all on function kibbo_private.notify_parent() from public, anon, authenticated;
drop trigger if exists kibbo_command_push on public.commands;
create trigger kibbo_command_push after insert on public.commands for each row execute function kibbo_private.notify_parent();
drop trigger if exists kibbo_battery_push on public.devices;
create trigger kibbo_battery_push after insert or update on public.devices for each row execute function kibbo_private.notify_parent();
commit;
