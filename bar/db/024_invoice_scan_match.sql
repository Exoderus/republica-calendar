begin;

create table bar_private.invoice_reference_scans (
 sha256 text primary key check(sha256 ~ '^[0-9a-f]{64}$'),
 evidence_id uuid not null references bar_private.purchase_cost_evidence(id)
);

alter table bar_private.invoice_reference_scans enable row level security;
revoke all on bar_private.invoice_reference_scans from public,anon,authenticated,service_role;

create function public.bar_invoice_scan_match(p_sha256 text) returns uuid
language plpgsql security definer set search_path=pg_catalog as $$
declare matched uuid[];
begin
 perform bar_private.application_member(array['admin','finance']);
 if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then return null; end if;
 select array_agg(e.id) into matched from bar_private.purchase_cost_evidence e
 where e.status<>'rejected' and (
   e.source_sha256=p_sha256 or exists(select 1 from bar_private.invoice_reference_scans s
   where s.sha256=p_sha256 and s.evidence_id=e.id)
 );
 if cardinality(matched)=1 then return matched[1]; end if;
 return null;
end $$;

revoke all on function public.bar_invoice_scan_match(text) from public,anon,authenticated,service_role;
grant execute on function public.bar_invoice_scan_match(text) to authenticated;

commit;
