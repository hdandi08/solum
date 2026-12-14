-- Product, bundle and mixed checkout. The Edge entry point is test-mode-only
-- on the development project; these RPCs are private service-role operations.
alter table public.orders add column basket_snapshot jsonb;
alter table public.orders drop constraint orders_checkout_shape;
alter table public.orders add constraint orders_checkout_shape check (
  case when checkout_version is null then kit_quantity=1
       when checkout_version='multi_kit_v1' then kit_quantity between 1 and 5 and kit_id is null
       when checkout_version='product_basket_v1' then kit_quantity between 0 and 5 and kit_id is null and basket_snapshot is not null
       else false end
);

create table public.product_basket_checkouts (
  id uuid primary key,
  quote jsonb not null,
  buyer jsonb not null,
  components jsonb not null default '{}',
  payment_id text unique,
  state text not null default 'held' check (state in ('held','paid','released','refunded')),
  order_id uuid unique references public.orders(id),
  expires_at timestamptz not null default (now()+interval '20 minutes'),
  updated_at timestamptz not null default now()
);
create index product_basket_checkouts_expiring on public.product_basket_checkouts(expires_at) where state='held';
alter table public.product_basket_checkouts enable row level security;
revoke all on public.product_basket_checkouts from public,anon,authenticated;
grant select,update on public.product_basket_checkouts to service_role;

create function public.reserve_product_basket(p_id uuid,p_quote jsonb,p_buyer jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.product_basket_checkouts%rowtype; line jsonb; part record; stock integer; held integer; components jsonb := '{}';
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,40));
  select * into a from public.product_basket_checkouts where id=p_id for update;
  if found then
    if a.quote<>p_quote or a.buyer<>p_buyer then raise exception 'basket_changed'; end if;
    return to_jsonb(a);
  end if;

  -- Lock kits first, then components in the same order for every basket.
  perform kit_id from public.kit_inventory where kit_id in ('ground','ritual') order by kit_id for update;
  for line in select value from jsonb_array_elements(p_quote->'items') where (value->>'is_kit')::boolean loop
    update public.kit_inventory set available_count=available_count-(line->>'quantity')::integer,updated_at=now()
      where kit_id=line->>'id' and available_count>=(line->>'quantity')::integer;
    if not found then raise exception 'basket_stock_unavailable'; end if;
  end loop;
  for part in
    select product_id,sum(qty)::integer as qty,bool_or(loose) as loose
    from (
      select 'product-'||n.value as product_id,(i.value->>'quantity')::integer as qty,true as loose
      from jsonb_array_elements(p_quote->'items') i
      cross join lateral jsonb_array_elements_text(i.value->'products') n
      where not (i.value->>'is_kit')::boolean
      union all
      select kp.product_id,kp.first_box_qty*(i.value->>'quantity')::integer,false
      from jsonb_array_elements(p_quote->'items') i
      join public.kit_products kp on kp.kit_id=i.value->>'id' and kp.first_box_qty>0
      where (i.value->>'is_kit')::boolean
    ) requirements group by product_id order by product_id
  loop
    select current_stock into stock from public.products where id=part.product_id and is_active for update;
    if not found then raise exception 'basket_stock_unavailable'; end if;
    held := 0;
    if part.loose then
      -- Stock assigned to other saleable or currently held legacy kits is not
      -- available for individual sale. Basket holds already deduct components.
      select coalesce(sum(kp.first_box_qty*(ki.available_count+coalesce(legacy.qty,0))),0)::integer into held
      from public.kit_products kp join public.kit_inventory ki using(kit_id)
      left join lateral (
        select sum(qty) as qty from (
          select 1 as qty from public.checkout_reservations r where r.state='held' and r.kit_id=ki.kit_id
          union all
          select (i.value->>'quantity')::integer from public.checkout_reservations r
          cross join lateral jsonb_array_elements(r.items_snapshot) i
          where r.state='held' and i.value->>'kit_id'=ki.kit_id
        ) legacy_units
      ) legacy on true
      where kp.product_id=part.product_id and kp.first_box_qty>0;
    end if;
    if stock-part.qty<held then raise exception 'basket_stock_unavailable'; end if;
    update public.products set current_stock=current_stock-part.qty where id=part.product_id;
    components:=components||jsonb_build_object(part.product_id,part.qty);
  end loop;

  insert into public.product_basket_checkouts(id,quote,buyer,components)
    values(p_id,p_quote,p_buyer,components) returning * into a;
  return to_jsonb(a);
end $$;

create function public.settle_product_basket(p_id uuid,p_payment_id text,p_outcome text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.product_basket_checkouts%rowtype; customer uuid; new_order uuid; line jsonb; part record; address jsonb;
begin
  select * into a from public.product_basket_checkouts where id=p_id for update;
  if not found or a.payment_id is distinct from p_payment_id then raise exception 'basket_payment_mismatch'; end if;
  if p_outcome='paid' and a.state='held' then
    insert into public.customers(email,first_name,last_name)
      values(a.buyer->>'email',a.buyer->>'first_name',nullif(a.buyer->>'last_name',''))
      on conflict(email) do update set email=excluded.email returning id into customer;
    address:=jsonb_build_object(
      'name',btrim(concat_ws(' ',a.buyer->>'first_name',a.buyer->>'last_name')),
      'line1',a.buyer->>'line1','line2',nullif(a.buyer->>'line2',''),'city',a.buyer->>'city',
      'postcode',a.buyer->>'postcode','country','GB','phone',nullif(a.buyer->>'phone','')
    );
    insert into public.orders(customer_id,stripe_payment_id,order_type,amount_pence,status,source,checkout_version,
        kit_quantity,shipping_address,inventory_kit_deducted,basket_snapshot)
      values(customer,p_payment_id,'first_box',(a.quote->>'amount_pence')::integer,'paid','first_batch','product_basket_v1',
        (a.quote->>'kit_quantity')::integer,address,true,a.quote)
      returning id into new_order;
    insert into public.inventory_transactions(product_id,transaction_type,quantity,reference_type,reference_id,notes)
      select key,'outbound_order',-(value::integer),'order',new_order::text,'Product basket checkout'
      from jsonb_each_text(a.components);
    update public.product_basket_checkouts set state='paid',order_id=new_order,updated_at=now() where id=p_id returning * into a;
    if exists(select 1 from public.checkout_full_refunds where payment_id=p_payment_id) then
      return public.settle_product_basket(p_id,p_payment_id,'refunded');
    end if;
  elsif (p_outcome='released' and a.state='held') or (p_outcome='refunded' and a.state='paid') then
    perform kit_id from public.kit_inventory where kit_id in ('ground','ritual') order by kit_id for update;
    for line in select value from jsonb_array_elements(a.quote->'items') where (value->>'is_kit')::boolean loop
      update public.kit_inventory set available_count=available_count+(line->>'quantity')::integer,updated_at=now()
        where kit_id=line->>'id';
    end loop;
    for part in select key,value from jsonb_each_text(a.components) order by key loop
      update public.products set current_stock=current_stock+part.value::integer where id=part.key;
      if p_outcome='refunded' then
        insert into public.inventory_transactions(product_id,transaction_type,quantity,reference_type,reference_id,notes)
          values(part.key,'adjustment',part.value::integer,'order',a.order_id::text,'Product basket full refund');
      end if;
    end loop;
    if p_outcome='refunded' then
      update public.orders set status='refunded',inventory_kit_restocked=true where id=a.order_id;
    end if;
    update public.product_basket_checkouts set state=p_outcome,updated_at=now() where id=p_id returning * into a;
  end if;
  return to_jsonb(a);
end $$;

revoke all on function public.reserve_product_basket(uuid,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.settle_product_basket(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_product_basket(uuid,jsonb,jsonb), public.settle_product_basket(uuid,text,text) to service_role;
