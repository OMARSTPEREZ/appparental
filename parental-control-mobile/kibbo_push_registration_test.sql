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
  insert into kibbo_private.sent as s values (auth.uid(),'registration-test',now())
    on conflict (owner,kind) do update set sent_at=now()
    where s.sent_at < now() - interval '1 minute';
  if found then
    perform net.http_post(url:='https://exp.host/--/api/v2/push/send',
      headers:='{"Content-Type":"application/json"}'::jsonb,
      body:=jsonb_build_object('to',$1,'title','Kibbo','body','Prueba de notificaciones remotas recibida.',
        'sound','default','channelId','parental-alerts','priority','high','ttl',120,
        'data',jsonb_build_object('kibboRemote',true,'category','registration-test')));
  end if;
end $$;
create or replace function public.kibbo_unregister_push(token text) returns void
language sql security definer set search_path = '' as $$
  delete from kibbo_private.push_devices d where d.owner=auth.uid() and d.token=$1;
$$;
revoke all on function public.kibbo_register_push(text), public.kibbo_unregister_push(text) from public, anon;
grant execute on function public.kibbo_register_push(text), public.kibbo_unregister_push(text) to authenticated;

notify pgrst, 'reload schema'; commit;