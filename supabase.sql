-- Mexican Train: capability-based shared rooms. Apply to a dedicated project.
-- No table is directly exposed. Edge-only RPCs authorize high-entropy room/key
-- pairs, validate all input, and enforce optimistic concurrency and quotas.
begin;
create schema if not exists mexican_train_private;
revoke all on schema mexican_train_private from public, anon, authenticated;
create table if not exists mexican_train_private.rooms (
  code text primary key check (code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$'),
  host_hash bytea not null,
  snapshot jsonb not null,
  revision bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table mexican_train_private.rooms enable row level security;
revoke all on all tables in schema mexican_train_private from public, anon, authenticated;
grant usage on schema mexican_train_private to service_role;
grant select, insert, update, delete on mexican_train_private.rooms to service_role;
create index if not exists mexican_train_rooms_created_idx on mexican_train_private.rooms(created_at);

create or replace function mexican_train_private.valid_game(g jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare p jsonb; r jsonb; n jsonb; count_players integer; first_double integer;
begin
  if jsonb_typeof(g) is distinct from 'object' or (g->>'version') is distinct from '1'
     or jsonb_typeof(g->'players') is distinct from 'array'
     or jsonb_typeof(g->'rounds') is distinct from 'array'
     or jsonb_typeof(g->'ended') is distinct from 'boolean'
     or coalesce(g->>'gameId','') !~ '^[A-Za-z0-9-]{1,80}$'
     or (g->>'start') not in ('6','9','12','15','18')
     or (g->>'blank') not in ('0','50')
     or g->>'start' is null or g->>'blank' is null then return false; end if;
  count_players := jsonb_array_length(g->'players'); first_double := (g->>'start')::integer;
  if count_players not between 2 and 20 or jsonb_array_length(g->'rounds') > first_double+1 then return false; end if;
  for p in select value from jsonb_array_elements(g->'players') loop
    if jsonb_typeof(p)<>'string' or length(trim(p#>>'{}')) not between 1 and 50 then return false; end if;
  end loop;
  for r in select value from jsonb_array_elements(g->'rounds') loop
    if jsonb_typeof(r)<>'array' or jsonb_array_length(r)<>count_players then return false; end if;
    for n in select value from jsonb_array_elements(r) loop
      if jsonb_typeof(n)<>'number' or n::text !~ '^[0-9]{1,5}$' then return false; end if;
    end loop;
  end loop;
  return true;
exception when others then return false;
end $$;

create or replace function mexican_train_private.valid_snapshot(s jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare g jsonb;
begin
  if jsonb_typeof(s) is distinct from 'object' or octet_length(s::text)>250000
     or jsonb_typeof(s->'history') is distinct from 'array'
     or jsonb_array_length(s->'history')>100
     or not mexican_train_private.valid_game(s->'active') then return false; end if;
  for g in select value from jsonb_array_elements(s->'history') loop
    if not mexican_train_private.valid_game(g) then return false; end if;
  end loop;
  return true;
exception when others then return false;
end $$;

create or replace function public.mt_create_room(p_code text, p_host_key text, p_snapshot jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r mexican_train_private.rooms;
begin
  if p_code is null or p_code !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$'
     or p_host_key is null or p_host_key !~ '^[a-f0-9]{64}$'
     or not mexican_train_private.valid_snapshot(p_snapshot) then
    raise exception 'Invalid room request' using errcode='22023';
  end if;
  -- Serialize creation to make the small public-use quota enforceable.
  perform pg_catalog.pg_advisory_xact_lock(183472811);
  if (select count(*) from mexican_train_private.rooms where created_at > now() - interval '1 day') >= 30
     or (select count(*) from mexican_train_private.rooms) >= 1000 then
    raise exception 'Room limit reached' using errcode='P0001';
  end if;
  insert into mexican_train_private.rooms(code,host_hash,snapshot)
  values(p_code,sha256(convert_to(p_host_key,'UTF8')),p_snapshot)
  returning * into r;
  return jsonb_build_object('code',r.code,'snapshot',r.snapshot,'revision',r.revision,'updatedAt',r.updated_at);
end $$;

create or replace function public.mt_get_room(p_code text, p_if_revision bigint default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when p_if_revision=r.revision then jsonb_build_object('code',r.code,'revision',r.revision,'unchanged',true)
  else jsonb_build_object('code',r.code,'snapshot',r.snapshot,'revision',r.revision,'updatedAt',r.updated_at) end
  from mexican_train_private.rooms r
  where r.code = p_code and p_code ~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$';
$$;

create or replace function public.mt_update_room(p_code text, p_host_key text, p_revision bigint, p_snapshot jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r mexican_train_private.rooms;
begin
  if p_host_key is null or p_host_key !~ '^[a-f0-9]{64}$'
     or p_revision is null or p_revision<1
     or not mexican_train_private.valid_snapshot(p_snapshot) then
    raise exception 'Invalid room request' using errcode='22023';
  end if;
  select * into r from mexican_train_private.rooms
    where code=p_code and host_hash=sha256(convert_to(p_host_key,'UTF8')) for update;
  if not found then raise exception 'Room or host key not recognized' using errcode='42501'; end if;
  if r.revision<>p_revision then
    return jsonb_build_object('conflict',true,'code',r.code,'snapshot',r.snapshot,'revision',r.revision,'updatedAt',r.updated_at);
  end if;
  update mexican_train_private.rooms set snapshot=p_snapshot,revision=revision+1,updated_at=now()
    where code=p_code returning * into r;
  return jsonb_build_object('code',r.code,'snapshot',r.snapshot,'revision',r.revision,'updatedAt',r.updated_at);
end $$;
-- Verify that a recovered host key is valid without editing the room.
create or replace function public.mt_verify_host(p_code text, p_host_key text)
returns boolean language sql stable security invoker set search_path = '' as $$
 select exists(select 1 from mexican_train_private.rooms where code=p_code
   and p_host_key ~ '^[a-f0-9]{64}$' and host_hash=sha256(convert_to(p_host_key,'UTF8')));
$$;
create or replace function public.mt_delete_room(p_code text, p_host_key text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  delete from mexican_train_private.rooms where code=p_code
    and p_host_key ~ '^[a-f0-9]{64}$' and host_hash=sha256(convert_to(p_host_key,'UTF8'));
  return found;
end $$;
revoke all on function public.mt_create_room(text,text,jsonb), public.mt_get_room(text,bigint),
 public.mt_update_room(text,text,bigint,jsonb), public.mt_verify_host(text,text),
 public.mt_delete_room(text,text) from public, anon, authenticated;
grant execute on function public.mt_create_room(text,text,jsonb), public.mt_get_room(text,bigint),
 public.mt_update_room(text,text,bigint,jsonb), public.mt_verify_host(text,text),
 public.mt_delete_room(text,text) to service_role;
revoke all on all functions in schema mexican_train_private from public, anon, authenticated;
grant execute on all functions in schema mexican_train_private to service_role;
commit;
