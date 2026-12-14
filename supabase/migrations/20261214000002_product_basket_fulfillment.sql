alter table public.orders
  add column fulfillment_parcels jsonb not null default '[]'::jsonb;

create or replace function public.guard_multi_kit_order()
returns trigger language plpgsql set search_path='' as $$
declare expected_parcels integer;
begin
  if tg_op='UPDATE'
    and old.checkout_version in ('multi_kit_v1','product_basket_v1')
    and new.checkout_version is distinct from old.checkout_version then
    raise exception 'checkout_order_snapshot_immutable';
  end if;

  if new.checkout_version='product_basket_v1' then
    if tg_op='UPDATE' and (
      new.basket_snapshot is distinct from old.basket_snapshot or
      new.shipping_address is distinct from old.shipping_address or
      new.amount_pence is distinct from old.amount_pence or
      new.kit_quantity is distinct from old.kit_quantity or
      new.stripe_payment_id is distinct from old.stripe_payment_id or
      new.customer_id is distinct from old.customer_id or
      new.currency is distinct from old.currency
    ) then raise exception 'basket_order_snapshot_immutable'; end if;

    expected_parcels:=new.kit_quantity + case when exists(
      select 1 from jsonb_array_elements(new.basket_snapshot->'items') as item
      where not (item->>'is_kit')::boolean
    ) then 1 else 0 end;
    if new.dispatch_status <> 'pending' or new.sendcloud_parcel_id is not null or new.tracking_number is not null then
      if jsonb_array_length(new.fulfillment_parcels) <> expected_parcels or
        exists(select 1 from jsonb_array_elements(new.fulfillment_parcels) as parcel
          where nullif(parcel->>'parcel_id','') is null or nullif(parcel->>'tracking_number','') is null) then
        raise exception 'basket_order_requires_all_parcels';
      end if;
    end if;
    return new;
  end if;

  if new.kit_quantity>1 or new.checkout_version='multi_kit_v1' then
    if new.dispatch_status<>'pending' or new.sendcloud_parcel_id is not null or new.tracking_number is not null or new.dispatched_at is not null then
      raise exception 'multi_kit_fulfillment_pending';
    end if;
    if tg_op='UPDATE' and old.checkout_version='multi_kit_v1' and (
      new.shipping_address is distinct from old.shipping_address or new.amount_pence is distinct from old.amount_pence or
      new.kit_quantity is distinct from old.kit_quantity or new.stripe_payment_id is distinct from old.stripe_payment_id or
      new.customer_id is distinct from old.customer_id or new.currency is distinct from old.currency
    ) then raise exception 'multi_kit_order_snapshot_immutable'; end if;
  end if;
  return new;
end $$;

create function public.record_basket_parcel_status(p_order_id uuid,p_parcel_id text,p_status text)
returns text language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; parcels jsonb; next_status text;
begin
  if p_status not in ('dispatched','delivered','failed') then raise exception 'invalid_parcel_status'; end if;
  select * into o from public.orders where id=p_order_id and checkout_version='product_basket_v1' for update;
  if not found or o.status <> 'paid' then return null; end if;
  if not exists(select 1 from jsonb_array_elements(o.fulfillment_parcels) as parcel where parcel->>'parcel_id'=p_parcel_id) then
    return null;
  end if;
  select jsonb_agg(case when parcel->>'parcel_id'=p_parcel_id and parcel->>'status'<>'delivered'
                         then jsonb_set(parcel,'{status}',to_jsonb(p_status))
                         else parcel end order by position)
    into parcels from jsonb_array_elements(o.fulfillment_parcels) with ordinality as entries(parcel,position);
  next_status:=case
    when not exists(select 1 from jsonb_array_elements(parcels) as parcel where parcel->>'status'<>'delivered') then 'delivered'
    when exists(select 1 from jsonb_array_elements(parcels) as parcel where parcel->>'status'='failed') then 'failed'
    else 'dispatched' end;
  update public.orders set fulfillment_parcels=parcels, dispatch_status=next_status,
    delivered_at=case when next_status='delivered' then coalesce(o.delivered_at,now()) else null end where id=p_order_id;
  return case when next_status<>o.dispatch_status then next_status end;
end $$;

create function public.refund_product_basket(p_id uuid,p_payment_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.product_basket_checkouts%rowtype; sent boolean;
begin
  select * into a from public.product_basket_checkouts where id=p_id and payment_id=p_payment_id for update;
  if not found then raise exception 'basket_payment_mismatch'; end if;
  if a.state<>'paid' then return to_jsonb(a); end if;
  select dispatch_status<>'pending' or jsonb_array_length(fulfillment_parcels)>0 into sent
    from public.orders where id=a.order_id for update;
  if not sent then return public.settle_product_basket(p_id,p_payment_id,'refunded'); end if;
  update public.orders set status='refunded' where id=a.order_id;
  update public.product_basket_checkouts set state='refunded',updated_at=now() where id=p_id returning * into a;
  return to_jsonb(a);
end $$;

revoke all on function public.record_basket_parcel_status(uuid,text,text), public.refund_product_basket(uuid,text) from public,anon,authenticated;
grant execute on function public.record_basket_parcel_status(uuid,text,text), public.refund_product_basket(uuid,text) to service_role;
