-- Persist review of V3 source specifications without altering the source text.
begin;

alter table bar_private.recipe_spec_components add column review_note text;

create function bar_private.application_spec_mapping(p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare spec bar_private.recipe_specifications; product uuid; line record; matched integer:=0;
begin
 select * into spec from bar_private.recipe_specifications where id=(p->>'id')::uuid for update;
 if not found or spec.status<>'draft' then raise exception 'Specificația trebuie să fie în stadiul Ciornă'; end if;
 if jsonb_typeof(p->'lines') is distinct from 'array' or jsonb_array_length(p->'lines')>200 then raise exception 'Componente nevalide'; end if;
 product:=nullif(p->>'product','')::uuid;
 if product is not null and not exists(select 1 from bar_private.products where id=product and active) then
   raise exception 'Alege un produs activ';
 end if;
 for line in select * from jsonb_to_recordset(p->'lines') as l(id uuid,stock_item_id uuid,state text,note text)
 loop
   if line.state not in ('unmapped','candidate','approved','not_stocked') or
       (line.state in ('approved','not_stocked') and length(btrim(coalesce(line.note,'')))=0) then
     raise exception 'Confirmarea sau excluderea componentei necesită o justificare';
   end if;
   if line.stock_item_id is not null and not exists(select 1 from bar_private.stock_items where id=line.stock_item_id and active) then
     raise exception 'Alege o materie primă activă';
   end if;
   update bar_private.recipe_spec_components c
     set stock_item_id=case when line.state in ('approved','candidate') then line.stock_item_id end,
       mapping_state=line.state,review_note=nullif(btrim(line.note),'')
   where c.id=line.id and c.specification_id=spec.id
     and (line.state<>'approved' or (c.kind in ('ingredient','garnish') and c.quantity is not null and exists(
       select 1 from bar_private.units u join bar_private.stock_items i on i.dimension=u.dimension
       where lower(btrim(c.unit))=u.code and i.id=line.stock_item_id)));
   if not found then raise exception 'Pentru o mapare directă, ingredientul trebuie să aibă cantitate și unitate compatibilă'; end if;
   matched:=matched+1;
 end loop;
 update bar_private.recipe_specifications set product_id=product where id=spec.id;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details)
 values(m,'catalog.spec.map','recipe_specification',spec.id::text,jsonb_build_object('reviewed_components',matched,'product_id',product));
 return to_jsonb(spec.id);
end $$;

create function bar_private.application_stock_rename(p jsonb,m uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog as $$
declare item uuid;
begin
 update bar_private.stock_items set name=btrim(p->>'name')
 where id=(p->>'id')::uuid and (name=p->>'expected') returning id into item;
 if not found then raise exception 'Denumirea a fost schimbată. Reîncarcă nomenclatorul înainte de a salva'; end if;
 insert into bar_private.audit_log(member_id,action,entity_type,entity_id,details)
 values(m,'catalog.stock.rename','stock_item',item::text,jsonb_build_object('previous_name',p->>'expected'));
 return to_jsonb(item);
end $$;

create or replace function public.bar_write(p_action text,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare m bar_private.members; obj uuid;
begin
 if jsonb_typeof(p) is distinct from 'object' then raise exception 'Date nevalide' using errcode='22023'; end if;
 if p_action in ('receipt.post','count.save','count.post','stock.thresholds') then
   m:=bar_private.application_member(array['admin','operations','finance']);
   return bar_private.application_inventory(p_action,p,m);
 end if;
 m:=bar_private.application_member(array['admin','finance']);
 case p_action
 when 'catalog.spec.map' then return bar_private.application_spec_mapping(p,m.id);
 when 'catalog.stock.rename' then return bar_private.application_stock_rename(p,m.id);
 when 'recipe.create','recipe.save','recipe.publish' then return bar_private.application_recipe(p_action,p,m.id);
 when 'invoice.save' then
   obj:=bar_private.application_invoice_save(p,m.id);
   insert into bar_private.audit_log(member_id,action,entity_type,entity_id) values(m.id,p_action,'invoice',obj::text);
   return to_jsonb(obj);
 when 'invoice.validate' then return to_jsonb(bar_private.validate_purchase_invoice((p->>'id')::uuid,m.id));
 when 'sales.stage','sales.review','sales.approve','sales.post' then return bar_private.application_sales_write(p_action,p,m.id);
 when 'finance.setup','finance.review','finance.reserve','finance.approve','budget.save','expense.save','expense.confirm' then
   return bar_private.application_finance(p_action,p,m.id);
 else raise exception 'Acțiune necunoscută' using errcode='22023';
 end case;
end $$;

revoke all on all functions in schema bar_private from public,anon,authenticated,service_role;

-- Supabase installs this event trigger function. It never needs a Data API grant.
do $$
begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
   execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
 end if;
end $$;

commit;
