-- Republica Bar: private, deny-by-default foundation. No personal data or secrets.
create schema bar_private;
revoke all on schema bar_private from public, anon, authenticated, service_role;
alter default privileges in schema bar_private revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema bar_private revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges in schema bar_private revoke execute on functions from public, anon, authenticated, service_role;

create table bar_private.members (
 id uuid primary key default gen_random_uuid(),
 email text not null unique check (email = lower(btrim(email)) and position('@' in email)>1),
 google_subject text unique,
 display_name text not null check (length(btrim(display_name))>0),
 role text not null check (role in ('admin','finance','operations')),
 active boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (not active or (google_subject is not null and length(btrim(google_subject))>0))
);
create table bar_private.audit_log (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default clock_timestamp(),
 db_actor text not null default current_user,
 member_id uuid references bar_private.members(id) on delete restrict,
 action text not null check (length(btrim(action))>0),
 entity_type text not null,
 entity_id text,
 details jsonb not null default '{}'::jsonb check (jsonb_typeof(details)='object')
);
alter table bar_private.members enable row level security;
alter table bar_private.audit_log enable row level security;
revoke all on all tables in schema bar_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema bar_private from public, anon, authenticated, service_role;

create function bar_private.audit_members() returns trigger
language plpgsql security invoker set search_path = pg_catalog
as $$
begin
 if tg_op = 'UPDATE' then
   new.updated_at := clock_timestamp();
 end if;
 insert into bar_private.audit_log(action, entity_type, entity_id, details)
 values ('member.' || lower(tg_op), 'member',
   case when tg_op='DELETE' then old.id::text else new.id::text end,
   case when tg_op='INSERT' then jsonb_build_object('role',new.role,'active',new.active)
        when tg_op='DELETE' then jsonb_build_object('role',old.role,'active',old.active)
        else jsonb_build_object('old_role',old.role,'new_role',new.role,'old_active',old.active,'new_active',new.active) end);
 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function bar_private.audit_members() from public, anon, authenticated, service_role;
create trigger members_audit before insert or update or delete on bar_private.members
for each row execute function bar_private.audit_members();

comment on schema bar_private is 'Internal Bar + Concessions data; never expose through Data API.';
comment on table bar_private.members is 'Default inactive; activate only after verified Google subject and approved allowlist. No automatic registration.';
comment on table bar_private.audit_log is 'Internal audit events. Application actor binding and append-only backend grants to be implemented before deployment.';
