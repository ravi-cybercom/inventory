-- Inventory POS: actions the browser can call. Each one checks permission itself.

-- ---------- sales ----------
create function public.pos_catalog(p_warehouse uuid, p_customer uuid default null) returns table (
  id uuid, name text, sku text, barcode text, category_id uuid, category text, brand text, unit text, allow_decimal boolean,
  sell_price numeric, tax_rate numeric, tax_inclusive boolean, auto_discount numeric, image_url text, stock numeric, expiry_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.need('pos.use','sales.manage');
  return query select p.id, p.name || coalesce(' - ' || p.variant_label, ''), p.sku, p.barcode, coalesce(c.parent_id, c.id), coalesce(pc.name, c.name), b.name, u.short_name, coalesce(u.allow_decimal,false),
    p.sell_price, coalesce(t.rate,0), p.tax_inclusive, app.auto_discount(p.id, p_customer), p.image_url, coalesce(s.qty,0), p.expiry_date
  from public.products p
  left join public.categories c on c.id = p.category_id left join public.categories pc on pc.id = c.parent_id
  left join public.brands b on b.id = p.brand_id left join public.units u on u.id = p.unit_id left join public.taxes t on t.id = p.tax_id
  left join public.stock_levels s on s.product_id = p.id and s.warehouse_id = p_warehouse
  where p.status = 'active' order by 2;
end $$;

create function public.quote_cart(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform app.need('pos.use','sales.manage');
  r := app.price_cart(p);
  return jsonb_set(r, '{lines}', (select jsonb_agg(x - 'cost') from jsonb_array_elements(r->'lines') x));
end $$;

-- brings the points earned on a sale in line with what the customer kept
create function app.earn(p_sale uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; per numeric := (select loyalty_spend from public.settings where id = 1); want int; have int;
begin
  select * into s from public.sales where id = p_sale;
  if s.customer_id is null then return; end if;
  select coalesce(sum(points), 0) into have from public.loyalty_entries where sale_id = p_sale and note like 'Earned%';
  if per = 0 and have = 0 then return; end if;
  want := case when s.status = 'void' then 0 when per = 0 then have else floor(greatest(s.total - s.returned, 0) / per) end;
  if want <> have then insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, p_sale, want - have, 'Earned on ' || s.number); end if;
end $$;
create function public.create_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; s public.sales; l jsonb; pay_row jsonb; wh uuid := (p->>'warehouse_id')::uuid; cust uuid := nullif(p->>'customer_id','')::uuid;
  d date := coalesce(nullif(p->>'sale_date','')::date, app.today()); cogs numeric := 0; net numeric := 0; cid uuid := nullif(p->>'client_id','')::uuid;
begin
  perform app.need('pos.use','sales.manage');
  if d <> app.today() then perform app.need('sales.manage'); end if;
  if d > app.today() then raise exception 'The sale date cannot be in the future.'; end if;
  if cid is not null then
    select * into s from public.sales where client_id = cid;
    if found then return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid); end if;
  end if;
  if not exists (select 1 from public.warehouses where id = wh and active) then raise exception 'Choose a warehouse.'; end if;
  if nullif(btrim(p->>'coupon_code'),'') is not null then perform 1 from public.coupons where code = upper(btrim(p->>'coupon_code')) for update; end if;
  -- lock products in one order so two tills never wait on each other
  perform 1 from public.products where id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x) order by id for share;
  perform 1 from public.stock_levels where warehouse_id = wh and product_id in (select (x->>'product_id')::uuid from jsonb_array_elements(p->'items') x) order by product_id for update;
  c := app.price_cart(p);
  insert into public.sales(number, client_id, source, customer_id, warehouse_id, store_id, sale_date, due_date, gross, item_discount, order_discount, coupon_id, coupon_code, coupon_discount, tax, round_off, total, custom, delivery_status, delivery_address, delivery_staff_id, note, created_by)
  values (app.next_no('INV'), cid, case when p->>'source' in ('invoice','online') then p->>'source' else 'pos' end, cust, wh, (select store_id from public.profiles where id = auth.uid()), d, nullif(p->>'due_date','')::date,
    (c->>'gross')::numeric, (c->>'item_discount')::numeric, (c->>'discount')::numeric, (c->>'coupon_id')::uuid, c->>'coupon_code', (c->>'coupon_discount')::numeric, (c->>'tax')::numeric, (c->>'round_off')::numeric, (c->>'total')::numeric, coalesce(p->'custom', '{}'),
    case when coalesce((p->>'delivery')::boolean, false) then 'pending' else 'none' end, nullif(p->>'delivery_address',''), nullif(p->>'delivery_staff_id','')::uuid, nullif(p->>'note',''), auth.uid())
  returning * into s;
  for l in select * from jsonb_array_elements(c->'lines') loop
    insert into public.sale_items(warranty_until, sale_id, product_id, name, sku, qty, unit_price, discount_pct, discount, tax_rate, net, tax, total, cost_price)
    values ((select (d + make_interval(days => case w.period when 'days' then w.duration else 0 end, months => case w.period when 'months' then w.duration when 'years' then 12 * w.duration else 0 end))::date from public.products x join public.warranties w on w.id = x.warranty_id where x.id = (l->>'product_id')::uuid), s.id, (l->>'product_id')::uuid, l->>'name', l->>'sku', (l->>'qty')::numeric, (l->>'unit_price')::numeric, (l->>'discount_pct')::numeric, (l->>'discount')::numeric, (l->>'rate')::numeric, (l->>'net')::numeric, (l->>'tax')::numeric, (l->>'total')::numeric, (l->>'cost')::numeric);
    perform app.move_stock((l->>'product_id')::uuid, wh, -(l->>'qty')::numeric, 'sale', 'sale', s.id, s.number, (l->>'cost')::numeric);
    cogs := cogs + round((l->>'qty')::numeric * (l->>'cost')::numeric, 2); net := net + (l->>'net')::numeric;
  end loop;
  if s.coupon_id is not null then insert into public.coupon_uses(coupon_id, sale_id, customer_id) values (s.coupon_id, s.id, cust); end if;
  perform app.post(d, 'sale', 'sale', s.id, 'Sale ' || s.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('receivable'), 'd', s.total), jsonb_build_object('a', app.acct('sales'), 'c', net), jsonb_build_object('a', app.acct('tax'), 'c', s.tax), jsonb_build_object('a', app.acct('rounding'), 'c', s.round_off),
    jsonb_build_object('a', app.acct('cogs'), 'd', cogs), jsonb_build_object('a', app.acct('inventory'), 'c', cogs)));
  for pay_row in select * from jsonb_array_elements(coalesce(p->'payments','[]')) loop
    perform app.pay(s.id, null, pay_row || jsonb_build_object('paid_on', d));
  end loop;
  select * into s from public.sales where id = s.id;
  if cust is null and s.paid < s.total then raise exception 'Choose a customer to sell on credit, or take the full amount.'; end if;
  perform app.earn(s.id);
  if nullif(p->>'held_id','') is not null then delete from public.held_orders where id = (p->>'held_id')::uuid; end if;
  if nullif(p->>'quotation_id','') is not null then
    update public.quotations set status = 'converted', sale_id = s.id where id = (p->>'quotation_id')::uuid and status <> 'converted';
    if not found then raise exception 'This quotation has already been turned into a sale.'; end if;
  end if;
  if nullif(p->>'online_order_id','') is not null then
    update public.online_orders set status = 'accepted', sale_id = s.id where id = (p->>'online_order_id')::uuid and status = 'new';
    if not found then raise exception 'This online order has already been handled.'; end if;
  end if;
  return jsonb_build_object('id', s.id, 'number', s.number, 'total', s.total, 'paid', s.paid, 'due', s.total - s.paid);
end $$;

create function public.add_payment(p jsonb) returns numeric language plpgsql security definer set search_path = '' as $$
begin
  if nullif(p->>'sale_id','') is not null then perform app.need('sales.manage','pos.use'); return app.pay((p->>'sale_id')::uuid, null, p);
  else perform app.need('purchases.manage','finance.manage'); return app.pay(null, (p->>'purchase_id')::uuid, p); end if;
end $$;

create function public.return_sale(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales; r public.sale_returns; x jsonb; it public.sale_items; q numeric; n numeric; t numeric; sn numeric := 0; st numeric := 0; cogs numeric := 0; back numeric; ro numeric := 0;
  d date := app.today(); rs boolean := coalesce((p->>'restock')::boolean, true);
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = (p->>'sale_id')::uuid for update;
  if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
  insert into public.sale_returns(number, sale_id, return_date, restock, reason, created_by) values (app.next_no('SR'), s.id, d, rs, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric, 3); continue when q is null or q = 0;
    select * into it from public.sale_items where id = (x->>'sale_item_id')::uuid and sale_id = s.id for update;
    if not found then raise exception 'That item is not on this sale.'; end if;
    if q < 0 or it.returned_qty + q > it.qty then raise exception 'You can return at most % of %.', trim_scale(it.qty - it.returned_qty), it.name; end if;
    n := round(it.net * (it.returned_qty + q) / it.qty, 2) - round(it.net * it.returned_qty / it.qty, 2);
    t := round(it.tax * (it.returned_qty + q) / it.qty, 2) - round(it.tax * it.returned_qty / it.qty, 2);
    update public.sale_items set returned_qty = returned_qty + q where id = it.id;
    insert into public.sale_return_items(return_id, sale_item_id, product_id, name, qty, total) values (r.id, it.id, it.product_id, it.name, q, n + t);
    if rs then
      -- goods come back at today's average cost, so the shelf value stays right
      select cost_price into it.cost_price from public.products where id = it.product_id;
      perform app.move_stock(it.product_id, s.warehouse_id, q, 'sale return', 'sale', s.id, r.number, it.cost_price);
      cogs := cogs + round(q * it.cost_price, 2);
    end if;
    sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.sale_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  -- the last item back also takes back the rounding
  if s.round_off <> 0 and not exists (select 1 from public.sale_items where sale_id = s.id and returned_qty < qty) then ro := s.round_off; end if;
  update public.sales set returned = returned + sn + st + ro where id = s.id returning * into s;
  perform app.post(d, 'sale return', 'sale', s.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('sales_returns'), 'd', sn), jsonb_build_object('a', app.acct('tax'), 'd', st), jsonb_build_object('a', app.acct('rounding'), 'd', ro), jsonb_build_object('a', app.acct('receivable'), 'c', sn + st + ro),
    jsonb_build_object('a', app.acct('inventory'), 'd', cogs), jsonb_build_object('a', app.acct('cogs'), 'c', cogs)));
  back := greatest(s.paid - (s.total - s.returned), 0);
  perform app.refund(s.id, null, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.sale_returns set net = sn, tax = st, total = sn + st + ro, refunded = back where id = r.id;
  perform app.earn(s.id);
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st + ro, 'refunded', back);
end $$;

create function public.void_sale(p_id uuid, p_reason text default null) returns void language plpgsql security definer set search_path = '' as $$
declare s public.sales; it public.sale_items; e record; j uuid; c numeric; adj numeric := 0;
begin
  perform app.need('sales.refund');
  select * into s from public.sales where id = p_id for update;
  if not found or s.status = 'void' then raise exception 'This sale is already void.'; end if;
  if s.returned > 0 then raise exception 'This sale has returns, so it cannot be voided.'; end if;
  for it in select * from public.sale_items where sale_id = s.id loop
    select cost_price into c from public.products where id = it.product_id;
    perform app.move_stock(it.product_id, s.warehouse_id, it.qty, 'void', 'sale', s.id, s.number, c);
    adj := adj + round(it.qty * c, 2) - round(it.qty * it.cost_price, 2);
  end loop;
  for e in select * from public.journal_entries where ref_type = 'sale' and ref_id = s.id order by created_at loop
    insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by) values (app.today(), 'void', 'sale', s.id, 'Void ' || s.number, auth.uid()) returning id into j;
    insert into public.journal_lines(entry_id, account_id, debit, credit) select j, account_id, credit, debit from public.journal_lines where entry_id = e.id;
  end loop;
  perform app.post(app.today(), 'void', 'sale', s.id, 'Void cost ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', adj), jsonb_build_object('a', app.acct('stock_adjust'), 'c', adj)));
  update public.gift_cards g set balance = g.balance + x.amt from (select gift_card_id, sum(amount) amt from public.payments where sale_id = s.id and gift_card_id is not null and not voided group by 1) x where g.id = x.gift_card_id;
  update public.payments set voided = true where sale_id = s.id;
  delete from public.coupon_uses where sale_id = s.id;
  update public.sales set status = 'void', paid = 0, note = concat_ws(' | ', note, 'Void: ' || nullif(p_reason,'')) where id = s.id;
  perform app.earn(s.id);
  insert into public.loyalty_entries(customer_id, sale_id, points, note) select s.customer_id, s.id, x, 'Given back, ' || s.number || ' void' from (select -coalesce(sum(points), 0) x from public.loyalty_entries where sale_id = s.id and note like 'Used%') q where x > 0;
end $$;

create function public.set_delivery(p_id uuid, p_status text, p_staff uuid default null, p_address text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sales where id = p_id and delivery_staff_id = auth.uid()) then perform app.need('sales.manage'); end if;
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  if app.has_perm('sales.manage') then
    update public.sales set delivery_status = p_status, delivery_staff_id = p_staff, delivery_address = nullif(p_address,'') where id = p_id and status <> 'void';
  else update public.sales set delivery_status = p_status where id = p_id and status <> 'void'; end if;
end $$;

create function public.save_quotation(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare c jsonb; q uuid := nullif(p->>'id','')::uuid; its jsonb;
begin
  perform app.need('sales.manage');
  c := app.price_cart(p - 'coupon_code');
  select jsonb_agg(jsonb_build_object('product_id', l->>'product_id', 'name', l->>'name', 'sku', l->>'sku', 'qty', (l->>'qty')::numeric, 'unit_price', (l->>'unit_price')::numeric, 'discount_pct', (l->>'discount_pct')::numeric, 'tax', (l->>'tax')::numeric, 'total', (l->>'total')::numeric)) into its from jsonb_array_elements(c->'lines') l;
  if q is null then
    insert into public.quotations(number, customer_id, warehouse_id, status, quote_date, valid_until, items, discount, tax, total, note, created_by)
    values (app.next_no('QT'), nullif(p->>'customer_id','')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'status',''),'draft'), coalesce(nullif(p->>'quote_date','')::date, app.today()), nullif(p->>'valid_until','')::date, its, (c->>'discount')::numeric, (c->>'tax')::numeric, (c->>'total')::numeric, nullif(p->>'note',''), auth.uid()) returning id into q;
  else
    update public.quotations set customer_id = nullif(p->>'customer_id','')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, status = coalesce(nullif(p->>'status',''), status), quote_date = coalesce(nullif(p->>'quote_date','')::date, quote_date), valid_until = nullif(p->>'valid_until','')::date,
      items = its, discount = (c->>'discount')::numeric, tax = (c->>'tax')::numeric, total = (c->>'total')::numeric, note = nullif(p->>'note','') where id = q and quotations.status <> 'converted';
    if not found then raise exception 'This quotation can no longer be changed.'; end if;
  end if;
  return q;
end $$;

create function public.issue_gift_card(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid; a public.accounts; amt numeric := round((p->>'amount')::numeric, 2); d date := app.today(); cd text;
begin
  perform app.need('promo.manage');
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  select * into a from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null and active;
  if not found then raise exception 'Choose how the gift card is paid for.'; end if;
  cd := upper(coalesce(nullif(btrim(p->>'code'),''), 'GC-' || substr(replace(gen_random_uuid()::text,'-',''),1,12)));
  insert into public.gift_cards(code, customer_id, amount, balance, issued_on, expires_on, created_by) values (cd, nullif(p->>'customer_id','')::uuid, amt, amt, d, nullif(p->>'expires_on','')::date, auth.uid()) returning id into g;
  perform app.post(d, 'gift card', 'gift_card', g, 'Gift card ' || cd, jsonb_build_array(jsonb_build_object('a', a.id, 'd', amt), jsonb_build_object('a', app.acct('gift_cards'), 'c', amt)));
  return g;
end $$;

-- ---------- products and stock ----------
create function app.adjust(p_product uuid, p_wh uuid, p_dir text, p_qty numeric, p_reason text, p_date date, p_note text) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.stock_adjustments; c numeric; v numeric;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than zero.'; end if;
  insert into public.stock_adjustments(number, product_id, warehouse_id, direction, qty, reason, adjust_date, note, created_by) values (app.next_no('ADJ'), p_product, p_wh, p_dir, p_qty, p_reason, p_date, p_note, auth.uid()) returning * into a;
  select cost_price into c from public.products where id = p_product;
  v := round(p_qty * c, 2) * case when p_dir = 'addition' then 1 else -1 end;
  perform app.move_stock(p_product, p_wh, case when p_dir = 'addition' then p_qty else -p_qty end, 'adjustment', 'adjustment', a.id, a.number, c);
  perform app.post(p_date, 'stock adjustment', 'adjustment', a.id, a.number || ' ' || p_reason, jsonb_build_array(jsonb_build_object('a', app.acct('inventory'), 'd', v), jsonb_build_object('a', app.acct(case when p_reason = 'Opening stock' then 'capital' else 'stock_adjust' end), 'c', v)));
  return a.id;
end $$;
create function public.adjust_stock(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare r text := coalesce(nullif(p->>'reason',''),'Stock count');
begin
  perform app.need('stock.manage');
  return app.adjust((p->>'product_id')::uuid, (p->>'warehouse_id')::uuid, p->>'direction', round((p->>'qty')::numeric,3), r, coalesce(nullif(p->>'adjust_date','')::date, app.today()), nullif(p->>'note',''));
end $$;

create function app.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid := nullif(p->>'id','')::uuid; r public.products; q numeric := coalesce(nullif(p->>'opening_stock','')::numeric, 0); sku_ text := nullif(btrim(p->>'sku'),'');
begin
  if nullif(btrim(p->>'name'),'') is null then raise exception 'Enter a product name.'; end if;
  if i is null then
    insert into public.products(name, sku) values (btrim(p->>'name'), coalesce(sku_, app.next_no('SKU'))) returning id into i;
  end if;
  update public.products set name = btrim(p->>'name'), sku = coalesce(sku_, sku), barcode = nullif(btrim(p->>'barcode'),''), description = nullif(p->>'description',''),
    category_id = nullif(p->>'category_id','')::uuid, brand_id = nullif(p->>'brand_id','')::uuid, unit_id = nullif(p->>'unit_id','')::uuid, tax_id = nullif(p->>'tax_id','')::uuid,
    tax_inclusive = coalesce((p->>'tax_inclusive')::boolean, false), cost_price = coalesce(nullif(p->>'cost_price','')::numeric, 0), sell_price = coalesce(nullif(p->>'sell_price','')::numeric, 0),
    discount_pct = coalesce(nullif(p->>'discount_pct','')::numeric, 0), min_qty = coalesce(nullif(p->>'min_qty','')::numeric, 0), expiry_date = nullif(p->>'expiry_date','')::date, image_url = nullif(p->>'image_url',''),
    tags = coalesce((select array_agg(distinct lower(btrim(t))) from jsonb_array_elements_text(coalesce(p->'tags','[]')) t where btrim(t) <> ''), '{}'), status = coalesce(nullif(p->>'status',''),'active'),
    parent_id = coalesce(nullif(p->>'parent_id','')::uuid, parent_id), variant_label = coalesce(nullif(p->>'variant_label',''), variant_label),
    warranty_id = nullif(p->>'warranty_id','')::uuid, custom = coalesce(p->'custom', custom)
  where id = i returning * into r;
  if not found then raise exception 'This product no longer exists.'; end if;
  if q > 0 and nullif(p->>'id','') is null then
    perform app.adjust(i, coalesce(nullif(p->>'warehouse_id','')::uuid, (select default_warehouse_id from public.settings where id = 1)), 'addition', q, 'Opening stock', app.today(), null);
  end if;
  return i;
end $$;
create function public.save_product(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; v text; base text; root uuid;
begin
  perform app.need('products.manage');
  i := app.save_product(p);
  -- each variant is its own product, with its own code, price and stock
  if jsonb_typeof(p->'variants') = 'array' and jsonb_array_length(p->'variants') > 0 then
    select sku, coalesce(parent_id, id) into base, root from public.products where id = i;
    for v in select btrim(x) from jsonb_array_elements_text(p->'variants') x where btrim(x) <> '' loop
      if not exists (select 1 from public.products where parent_id = root and lower(variant_label) = lower(v)) then
        perform app.save_product((p - 'id' - 'barcode' - 'variants' - 'opening_stock') || jsonb_build_object('sku', base || '-' || upper(regexp_replace(v, '[^A-Za-z0-9]+', '', 'g')), 'parent_id', root, 'variant_label', v));
      end if;
    end loop;
  end if;
  return i;
end $$;
create function public.delete_product(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('products.manage');
  begin
    delete from public.products where id = p_id;
    return 'deleted';
  exception when foreign_key_violation then
    update public.products set status = 'archived' where id = p_id;
    return 'archived';
  end;
end $$;
create function public.import_products(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n int := 0; added int := 0; changed int := 0; errs jsonb := '[]'; cat uuid; sub uuid; br uuid; un uuid; tx uuid; ex uuid; m text;
begin
  perform app.need('products.manage');
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import at most 2,000 rows at a time.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      cat := null; sub := null; br := null; un := null; tx := null; ex := null;
      if nullif(btrim(r->>'category'),'') is not null then
        select id into cat from public.categories where lower(name) = lower(btrim(r->>'category')) and parent_id is null;
        if cat is null then insert into public.categories(name) values (btrim(r->>'category')) returning id into cat; end if;
        if nullif(btrim(r->>'sub_category'),'') is not null then
          select id into sub from public.categories where lower(name) = lower(btrim(r->>'sub_category')) and parent_id = cat;
          if sub is null then insert into public.categories(name, parent_id) values (btrim(r->>'sub_category'), cat) returning id into sub; end if;
        end if;
      end if;
      if nullif(btrim(r->>'brand'),'') is not null then
        select id into br from public.brands where lower(name) = lower(btrim(r->>'brand'));
        if br is null then insert into public.brands(name) values (btrim(r->>'brand')) returning id into br; end if;
      end if;
      if nullif(btrim(r->>'unit'),'') is not null then
        select id into un from public.units where lower(name) = lower(btrim(r->>'unit')) or lower(short_name) = lower(btrim(r->>'unit')) limit 1;
        if un is null then raise exception 'Unit "%" does not exist', r->>'unit'; end if;
      end if;
      if nullif(btrim(r->>'tax_rate'),'') is not null then
        select id into tx from public.taxes where rate = (r->>'tax_rate')::numeric and active order by created_at limit 1;
        if tx is null then raise exception 'There is no tax with rate %', r->>'tax_rate'; end if;
      end if;
      select id into ex from public.products where sku = nullif(btrim(r->>'sku'),'');
      if ex is null then
        perform app.save_product(r || jsonb_build_object('category_id', coalesce(sub, cat), 'brand_id', br, 'unit_id', un, 'tax_id', tx, 'tags', '[]'::jsonb));
        added := added + 1;
      else
        update public.products set name = coalesce(nullif(btrim(r->>'name'),''), name), barcode = coalesce(nullif(btrim(r->>'barcode'),''), barcode), category_id = coalesce(sub, cat, category_id), brand_id = coalesce(br, brand_id), unit_id = coalesce(un, unit_id), tax_id = coalesce(tx, tax_id),
          cost_price = coalesce(nullif(r->>'cost_price','')::numeric, cost_price), sell_price = coalesce(nullif(r->>'sell_price','')::numeric, sell_price), min_qty = coalesce(nullif(r->>'min_qty','')::numeric, min_qty), expiry_date = coalesce(nullif(r->>'expiry_date','')::date, expiry_date) where id = ex;
        changed := changed + 1;
      end if;
    exception when others then
      get stacked diagnostics m = message_text;
      errs := errs || jsonb_build_array(jsonb_build_object('row', n, 'name', r->>'name', 'error', m));
    end;
  end loop;
  return jsonb_build_object('added', added, 'updated', changed, 'errors', errs);
end $$;

create function public.save_transfer(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare t uuid; x jsonb;
begin
  perform app.need('stock.manage');
  if p->>'from_id' = p->>'to_id' then raise exception 'Choose two different warehouses.'; end if;
  insert into public.stock_transfers(number, from_id, to_id, transfer_date, note, created_by) values (app.next_no('TRF'), (p->>'from_id')::uuid, (p->>'to_id')::uuid, coalesce(nullif(p->>'transfer_date','')::date, app.today()), nullif(p->>'note',''), auth.uid()) returning id into t;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    insert into public.stock_transfer_items(transfer_id, product_id, qty, unit_cost) select t, id, round((x->>'qty')::numeric,3), cost_price from public.products where id = (x->>'product_id')::uuid;
  end loop;
  if coalesce(p->>'status','pending') <> 'pending' then perform public.set_transfer_status(t, p->>'status'); end if;
  return t;
end $$;
create function public.set_transfer_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare t public.stock_transfers; i public.stock_transfer_items;
begin
  perform app.need('stock.manage');
  select * into t from public.stock_transfers where id = p_id for update;
  if not found or t.status in ('completed','cancelled') then raise exception 'This transfer is closed.'; end if;
  if p_status not in ('in_transit','completed','cancelled') or p_status = t.status then raise exception 'That status is not possible.'; end if;
  for i in select * from public.stock_transfer_items where transfer_id = t.id order by product_id loop
    if t.status = 'pending' and p_status in ('in_transit','completed') then perform app.move_stock(i.product_id, t.from_id, -i.qty, 'transfer out', 'transfer', t.id, t.number, i.unit_cost); end if;
    if p_status = 'completed' then perform app.move_stock(i.product_id, t.to_id, i.qty, 'transfer in', 'transfer', t.id, t.number, i.unit_cost); end if;
    if t.status = 'in_transit' and p_status = 'cancelled' then perform app.move_stock(i.product_id, t.from_id, i.qty, 'transfer cancelled', 'transfer', t.id, t.number, i.unit_cost); end if;
  end loop;
  update public.stock_transfers set status = p_status where id = t.id;
end $$;

-- ---------- purchases ----------
create function public.save_purchase(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare b public.purchases; x jsonb; pr record; g numeric; tot numeric := 0; run numeric := 0; pd numeric := 0; ps numeric := 0; sd numeric; ss numeric; net_ numeric; tx numeric; sn numeric := 0; st numeric := 0; it public.purchase_items;
  disc numeric := coalesce(nullif(p->>'discount','')::numeric,0); ship numeric := coalesce(nullif(p->>'shipping','')::numeric,0); want text := coalesce(nullif(p->>'status',''),'draft');
begin
  perform app.need('purchases.manage');
  if nullif(p->>'supplier_id','') is null then raise exception 'Choose a supplier.'; end if;
  if nullif(p->>'warehouse_id','') is null then raise exception 'Choose a warehouse.'; end if;
  if coalesce(jsonb_array_length(p->'items'),0) = 0 then raise exception 'Add at least one product.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.purchases(number, supplier_id, warehouse_id, order_date, created_by) values (app.next_no('PO'), (p->>'supplier_id')::uuid, (p->>'warehouse_id')::uuid, coalesce(nullif(p->>'order_date','')::date, app.today()), auth.uid()) returning * into b;
  else
    select * into b from public.purchases where id = (p->>'id')::uuid for update;
    if not found or b.status in ('received','cancelled') then raise exception 'This order can no longer be changed.'; end if;
    delete from public.purchase_items where purchase_id = b.id;
  end if;
  for x in select * from jsonb_array_elements(p->'items') loop
    select z.id, z.name || coalesce(' - ' || z.variant_label,'') as name, coalesce(t.rate,0) rate into pr from public.products z left join public.taxes t on t.id = z.tax_id where z.id = (x->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    g := round((x->>'qty')::numeric * (x->>'unit_cost')::numeric, 2);
    insert into public.purchase_items(purchase_id, product_id, name, qty, unit_cost, tax_rate, net) values (b.id, pr.id, pr.name, round((x->>'qty')::numeric,3), (x->>'unit_cost')::numeric, coalesce(nullif(x->>'tax_rate','')::numeric, pr.rate), g);
    tot := tot + g;
  end loop;
  if disc > tot then raise exception 'The discount is more than the order.'; end if;
  for it in select * from public.purchase_items where purchase_id = b.id order by id loop
    run := run + it.net;
    sd := case when tot = 0 then 0 else round(disc * run / tot, 2) - pd end; pd := pd + sd;
    ss := case when tot = 0 then 0 else round(ship * run / tot, 2) - ps end; ps := ps + ss;
    net_ := it.net - sd; tx := round(net_ * it.tax_rate / 100, 2);
    update public.purchase_items set net = net_, tax = tx, landed = net_ + ss where id = it.id;
    sn := sn + net_; st := st + tx;
  end loop;
  if tot = 0 then ship := 0; end if;
  update public.purchases set supplier_id = (p->>'supplier_id')::uuid, warehouse_id = (p->>'warehouse_id')::uuid, order_date = coalesce(nullif(p->>'order_date','')::date, order_date), expected_date = nullif(p->>'expected_date','')::date, supplier_ref = nullif(p->>'supplier_ref',''),
    discount = disc, shipping = ship, net = sn, tax = st, total = sn + st + ship, note = nullif(p->>'note','') where id = b.id;
  if want <> b.status then perform public.set_purchase_status(b.id, want); end if;
  if want = 'received' and jsonb_typeof(p->'payment') = 'object' then perform app.pay(null, b.id, p->'payment'); end if;
  return b.id;
end $$;
create function public.set_purchase_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.purchases; i public.purchase_items; q numeric; c numeric; nc numeric; diff numeric := 0; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = p_id for update;
  if not found or b.status in ('received','cancelled') then raise exception 'This order is closed.'; end if;
  if p_status not in ('draft','sent','approved','received','cancelled') then raise exception 'That status is not possible.'; end if;
  if p_status = 'received' then
    perform set_config('app.costing', 'on', true);
    for i in select * from public.purchase_items where purchase_id = b.id order by product_id loop
      select cost_price into c from public.products where id = i.product_id for update;
      select greatest(coalesce(sum(qty),0),0) into q from public.stock_levels where product_id = i.product_id;
      nc := round((q * c + i.landed) / (q + i.qty), 4);
      perform app.move_stock(i.product_id, b.warehouse_id, i.qty, 'purchase', 'purchase', b.id, b.number, round(i.landed / i.qty, 4));
      update public.products set cost_price = nc where id = i.product_id;
      -- the average is kept to 4 decimals; book the rounding so stock value and ledger agree
      diff := diff + (round((q + i.qty) * nc, 2) - round(q * c, 2) - i.landed);
    end loop;
    perform set_config('app.costing', 'off', true);
    perform app.post(d, 'purchase', 'purchase', b.id, 'Purchase ' || b.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('inventory'), 'd', b.net + b.shipping + diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff),
      jsonb_build_object('a', app.acct('tax'), 'd', b.tax), jsonb_build_object('a', app.acct('payable'), 'c', b.total)));
    update public.purchases set received_date = d where id = b.id;
  end if;
  update public.purchases set status = p_status where id = b.id;
end $$;
create function public.return_purchase(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.purchases; r public.purchase_returns; x jsonb; i public.purchase_items; q numeric; n numeric; t numeric; c numeric; sn numeric := 0; st numeric := 0; val numeric := 0; back numeric; d date := app.today();
begin
  perform app.need('purchases.manage');
  select * into b from public.purchases where id = (p->>'purchase_id')::uuid for update;
  if not found or b.status <> 'received' then raise exception 'Only received purchases can be returned.'; end if;
  insert into public.purchase_returns(number, purchase_id, return_date, reason, created_by) values (app.next_no('PR'), b.id, d, nullif(p->>'reason',''), auth.uid()) returning * into r;
  for x in select * from jsonb_array_elements(p->'items') loop
    q := round((x->>'qty')::numeric,3); continue when q is null or q = 0;
    select * into i from public.purchase_items where id = (x->>'purchase_item_id')::uuid and purchase_id = b.id for update;
    if not found then raise exception 'That item is not on this purchase.'; end if;
    if q < 0 or i.returned_qty + q > i.qty then raise exception 'You can return at most % of %.', trim_scale(i.qty - i.returned_qty), i.name; end if;
    n := round(i.net * (i.returned_qty + q) / i.qty, 2) - round(i.net * i.returned_qty / i.qty, 2);
    t := round(i.tax * (i.returned_qty + q) / i.qty, 2) - round(i.tax * i.returned_qty / i.qty, 2);
    select cost_price into c from public.products where id = i.product_id;
    update public.purchase_items set returned_qty = returned_qty + q where id = i.id;
    insert into public.purchase_return_items(return_id, purchase_item_id, product_id, name, qty, total) values (r.id, i.id, i.product_id, i.name, q, n + t);
    perform app.move_stock(i.product_id, b.warehouse_id, -q, 'purchase return', 'purchase', b.id, r.number, c);
    val := val + round(q * c, 2); sn := sn + n; st := st + t;
  end loop;
  if not exists (select 1 from public.purchase_return_items where return_id = r.id) then raise exception 'Choose at least one item to return.'; end if;
  update public.purchases set returned = returned + sn + st where id = b.id returning * into b;
  perform app.post(d, 'purchase return', 'purchase', b.id, 'Return ' || r.number, jsonb_build_array(
    jsonb_build_object('a', app.acct('payable'), 'd', sn + st), jsonb_build_object('a', app.acct('inventory'), 'c', val), jsonb_build_object('a', app.acct('tax'), 'c', st), jsonb_build_object('a', app.acct('stock_adjust'), 'c', sn - val)));
  back := greatest(b.paid - (b.total - b.returned), 0);
  perform app.refund(null, b.id, nullif(p->>'account_id','')::uuid, back, d, r.number);
  update public.purchase_returns set net = sn, tax = st, total = sn + st, refunded = back where id = r.id;
  return jsonb_build_object('id', r.id, 'number', r.number, 'total', sn + st, 'refunded', back);
end $$;

-- ---------- finance ----------
create function public.save_entry(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.finance_entries; k text := p->>'kind'; amt numeric := round((p->>'amount')::numeric,2);
begin
  perform app.need('finance.manage');
  if k not in ('expense','income') then raise exception 'Unknown kind.'; end if;
  if not exists (select 1 from public.accounts where id = nullif(p->>'category_id','')::uuid and type = k) then raise exception 'Choose a category.'; end if;
  if not exists (select 1 from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null) then raise exception 'Choose an account.'; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if nullif(p->>'id','') is null then
    insert into public.finance_entries(number, kind, category_id, account_id, amount, entry_date, payee, note, created_by) values (app.next_no(case when k='expense' then 'EXP' else 'INC' end), k, (p->>'category_id')::uuid, (p->>'account_id')::uuid, amt, coalesce(nullif(p->>'entry_date','')::date, app.today()), nullif(p->>'payee',''), nullif(p->>'note',''), auth.uid()) returning * into e;
  else
    update public.finance_entries set category_id = (p->>'category_id')::uuid, account_id = (p->>'account_id')::uuid, amount = amt, entry_date = coalesce(nullif(p->>'entry_date','')::date, entry_date), payee = nullif(p->>'payee',''), note = nullif(p->>'note','') where id = (p->>'id')::uuid and kind = k returning * into e;
    if not found then raise exception 'This entry no longer exists.'; end if;
    delete from public.journal_entries where ref_type = 'finance_entry' and ref_id = e.id;
  end if;
  perform app.post(e.entry_date, k, 'finance_entry', e.id, e.number || coalesce(' ' || e.payee,''), case when k = 'expense'
    then jsonb_build_array(jsonb_build_object('a', e.category_id, 'd', amt), jsonb_build_object('a', e.account_id, 'c', amt))
    else jsonb_build_array(jsonb_build_object('a', e.account_id, 'd', amt), jsonb_build_object('a', e.category_id, 'c', amt)) end);
  return e.id;
end $$;
create function public.delete_entry(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  delete from public.journal_entries where ref_type = 'finance_entry' and ref_id = p_id;
  delete from public.finance_entries where id = p_id;
end $$;
create function public.transfer_money(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.money_transfers; amt numeric := round((p->>'amount')::numeric,2);
begin
  perform app.need('finance.manage');
  if p->>'from_id' = p->>'to_id' then raise exception 'Choose two different accounts.'; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if (select count(*) from public.accounts where id in ((p->>'from_id')::uuid, (p->>'to_id')::uuid) and money_kind is not null) <> 2 then raise exception 'Choose two money accounts.'; end if;
  insert into public.money_transfers(number, from_id, to_id, amount, transfer_date, note, created_by) values (app.next_no('MT'), (p->>'from_id')::uuid, (p->>'to_id')::uuid, amt, coalesce(nullif(p->>'transfer_date','')::date, app.today()), nullif(p->>'note',''), auth.uid()) returning * into t;
  perform app.post(t.transfer_date, 'transfer', 'money_transfer', t.id, t.number, jsonb_build_array(jsonb_build_object('a', t.to_id, 'd', amt), jsonb_build_object('a', t.from_id, 'c', amt)));
  return t.id;
end $$;
create function public.delete_money_transfer(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  delete from public.journal_entries where ref_type = 'money_transfer' and ref_id = p_id;
  delete from public.money_transfers where id = p_id;
end $$;
create function public.set_opening_balance(p_account uuid, p_amount numeric) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('finance.manage');
  if not exists (select 1 from public.accounts where id = p_account and money_kind is not null) then raise exception 'Choose a money account.'; end if;
  delete from public.journal_entries where ref_type = 'opening' and ref_id = p_account;
  perform app.post(app.today(), 'opening balance', 'opening', p_account, 'Opening balance', jsonb_build_array(jsonb_build_object('a', p_account, 'd', p_amount), jsonb_build_object('a', app.acct('capital'), 'c', p_amount)));
end $$;

-- ---------- HR ----------
create function public.punch(p_action text) returns public.attendance language plpgsql security definer set search_path = '' as $$
declare e public.employees; a public.attendance; d date := app.today(); st time; late boolean := false; g int; tz text;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select * into e from public.employees where user_id = auth.uid() and status = 'active';
  if not found then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  select * into a from public.attendance where employee_id = e.id and day = d for update;
  if p_action = 'in' then
    if a.check_in is not null then raise exception 'You have already punched in today.'; end if;
    select late_grace_minutes, timezone into g, tz from public.settings where id = 1;
    select starts_at into st from public.shifts where id = e.shift_id;
    if st is not null then late := (now() at time zone tz) > d + st + make_interval(mins => g); end if;
    insert into public.attendance(employee_id, day, status, check_in) values (e.id, d, case when late then 'late' else 'present' end, now())
    on conflict (employee_id, day) do update set check_in = now(), status = excluded.status returning * into a;
  elsif a.check_in is null then raise exception 'Punch in first.';
  elsif a.check_out is not null then raise exception 'You have already punched out today.';
  elsif p_action = 'break_start' then
    if a.break_started is not null then raise exception 'You are already on a break.'; end if;
    update public.attendance set break_started = now() where id = a.id returning * into a;
  elsif p_action = 'break_end' then
    if a.break_started is null then raise exception 'You are not on a break.'; end if;
    update public.attendance set break_minutes = break_minutes + round(extract(epoch from now() - break_started) / 60)::int, break_started = null where id = a.id returning * into a;
  elsif p_action = 'out' then
    update public.attendance set break_minutes = break_minutes + coalesce(round(extract(epoch from now() - break_started) / 60)::int, 0), break_started = null, check_out = now() where id = a.id returning * into a;
  else raise exception 'Unknown action.'; end if;
  return a;
end $$;
create function public.request_leave(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare e uuid; l uuid;
begin
  if not app.is_active() then raise exception 'You do not have permission to do this.' using errcode='42501'; end if;
  select id into e from public.employees where user_id = auth.uid();
  if e is null then raise exception 'Your login is not linked to an employee yet. Ask an admin to link it on the Employees page.'; end if;
  insert into public.leaves(employee_id, leave_type_id, from_date, to_date, reason) values (e, (p->>'leave_type_id')::uuid, (p->>'from_date')::date, (p->>'to_date')::date, nullif(p->>'reason','')) returning id into l;
  return l;
end $$;
create function public.decide_leave(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare l public.leaves;
begin
  perform app.need('hr.manage');
  if p_status not in ('approved','rejected') then raise exception 'That status is not possible.'; end if;
  update public.leaves set status = p_status where id = p_id and status = 'pending' returning * into l;
  if not found then raise exception 'This request has already been decided.'; end if;
  if p_status = 'approved' then
    insert into public.attendance(employee_id, day, status) select l.employee_id, g::date, 'leave' from generate_series(l.from_date, l.to_date, interval '1 day') g on conflict (employee_id, day) do nothing;
  end if;
end $$;
create function public.generate_payroll(p_month date) returns int language plpgsql security definer set search_path = '' as $$
declare e public.employees; m date := date_trunc('month', p_month)::date; days int; un numeric; cut numeric; n int := 0;
begin
  perform app.need('hr.manage');
  days := extract(day from (m + interval '1 month' - interval '1 day'));
  for e in select * from public.employees x where status = 'active' and salary > 0 and (join_date is null or join_date < m + interval '1 month') and not exists (select 1 from public.payroll where employee_id = x.id and month = m) loop
    select coalesce(sum(case a.status when 'absent' then 1 when 'half_day' then 0.5
      when 'leave' then case when exists (select 1 from public.leaves l join public.leave_types t on t.id = l.leave_type_id where l.employee_id = e.id and l.status = 'approved' and a.day between l.from_date and l.to_date and not t.paid) then 1 else 0 end
      else 0 end), 0) into un from public.attendance a where a.employee_id = e.id and a.day >= m and a.day < m + interval '1 month';
    cut := round(e.salary * un / days, 2);
    insert into public.payroll(number, employee_id, month, basic, deductions, gross, deducted, net, unpaid_days)
    values (app.next_no('PS'), e.id, m, e.salary, case when cut > 0 then jsonb_build_array(jsonb_build_object('label','Unpaid days','amount',cut)) else '[]' end, e.salary, cut, e.salary - cut, un);
    n := n + 1;
  end loop;
  return n;
end $$;
create function public.save_payroll(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare g numeric; d numeric; b numeric := round((p->>'basic')::numeric,2);
begin
  perform app.need('hr.manage');
  select b + coalesce(sum(round((x->>'amount')::numeric,2)),0) into g from jsonb_array_elements(p->'allowances') x;
  select coalesce(sum(round((x->>'amount')::numeric,2)),0) into d from jsonb_array_elements(p->'deductions') x;
  if d > g then raise exception 'Deductions are more than the salary.'; end if;
  update public.payroll set basic = b, allowances = p->'allowances', deductions = p->'deductions', gross = g, deducted = d, net = g - d where id = (p->>'id')::uuid and status = 'pending';
  if not found then raise exception 'This salary is already paid.'; end if;
end $$;
create function public.pay_payroll(p_id uuid, p_account uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.payroll; a uuid; unp numeric;
begin
  perform app.need('hr.manage');
  select id into a from public.accounts where id = p_account and money_kind is not null and active;
  if a is null then raise exception 'Choose the account to pay from.'; end if;
  update public.payroll set status = 'paid', account_id = a, paid_on = app.today() where id = p_id and status = 'pending' returning * into r;
  if not found then raise exception 'This salary is already paid.'; end if;
  -- unpaid days were never earned; other deductions are owed onward (tax, fund)
  select coalesce(sum((x->>'amount')::numeric),0) into unp from jsonb_array_elements(r.deductions) x where x->>'label' = 'Unpaid days';
  perform app.post(app.today(), 'salary', 'payroll', r.id, 'Salary ' || r.number, jsonb_build_array(jsonb_build_object('a', app.acct('salaries'), 'd', r.gross - unp), jsonb_build_object('a', a, 'c', r.net), jsonb_build_object('a', app.acct('payroll_due'), 'c', r.deducted - unp)));
end $$;

-- ---------- users ----------
create function public.my_access() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'phone', u.phone, 'status', u.status, 'role', r.name, 'permissions', case when u.status = 'active' and r.active then r.permissions else '{}' end, 'store_id', u.store_id, 'avatar_url', u.avatar_url, 'prefs', u.prefs,
    'warehouse_id', coalesce((select warehouse_id from public.stores where id = u.store_id), (select default_warehouse_id from public.settings where id = 1)))
  from public.profiles u left join public.roles r on r.id = u.role_id where u.id = auth.uid();
$$;
create function public.update_my_profile(p_name text, p_phone text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(p_name),'') is null then raise exception 'Enter your name.'; end if;
  update public.profiles set full_name = btrim(p_name), phone = nullif(p_phone,'') where id = auth.uid();
end $$;
create function public.set_user(p_id uuid, p_role uuid, p_status text, p_store uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare is_admin boolean := app.has_perm('*'); was_admin boolean; to_admin boolean;
begin
  perform app.need('users.manage');
  perform pg_advisory_xact_lock(727001);
  select coalesce(r.permissions @> array['*'], false) into was_admin from public.profiles u left join public.roles r on r.id = u.role_id where u.id = p_id;
  if not found then raise exception 'This user no longer exists.'; end if;
  select coalesce((select permissions @> array['*'] from public.roles where id = p_role), false) into to_admin;
  if (was_admin or to_admin) and not is_admin then raise exception 'Only an admin can do this.' using errcode='42501'; end if;
  if not is_admin and exists (select 1 from public.roles r, unnest(r.permissions) x where r.id = p_role and not app.has_perm(x)) then raise exception 'You cannot give a role more access than your own.' using errcode='42501'; end if;
  if p_status = 'active' and p_role is null then raise exception 'Choose a role first.'; end if;
  update public.profiles set role_id = p_role, status = p_status, store_id = p_store where id = p_id;
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.permissions @> array['*']) then raise exception 'There must always be at least one active admin.'; end if;
end $$;
create function app.on_role_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id where u.status = 'active' and r.active and r.permissions @> array['*'])
     and exists (select 1 from public.profiles) then raise exception 'There must always be at least one active admin.'; end if;
  return null;
end $$;
create trigger role_change after update or delete on public.roles for each row execute function app.on_role_change();
create function public.set_gift_card(p_id uuid, p_active boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.need('promo.manage');
  update public.gift_cards set active = p_active where id = p_id;
end $$;
