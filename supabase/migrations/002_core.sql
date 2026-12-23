-- Inventory POS: helpers, permissions, ledger and stock posting (not callable from the browser)

-- the address a request came from, as Supabase's own edge reports it
create function app.my_ip() returns inet language plpgsql stable set search_path = '' as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return nullif(btrim(coalesce(h->>'cf-connecting-ip', split_part(coalesce(h->>'x-forwarded-for',''), ',', 1))), '')::inet;
exception when others then return null;
end $$;
-- blocked addresses get nothing, and people who turned on two-step sign-in must have used it
create function app.gate() returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.banned_ips where address >>= app.my_ip())
    and (coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'aal', 'aal1') = 'aal2' or not exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'));
$$;
create function app.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.status = 'active' and r.active
      and (r.permissions @> array['*'] or r.permissions @> array[p])
      and (r.permissions @> array['*'] or not (select maintenance from public.settings where id = 1))
  ) and app.gate();
$$;
create function app.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles u join public.roles r on r.id = u.role_id
                 where u.id = auth.uid() and u.status = 'active' and r.active and (r.permissions @> array['*'] or not (select maintenance from public.settings where id = 1))) and app.gate();
$$;
create function app.need(variadic p text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
declare x text;
begin
  foreach x in array p loop if app.has_perm(x) then return; end if; end loop;
  raise exception 'You do not have permission to do this.' using errcode = '42501';
end $$;
create function app.today() returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from public.settings where id = 1), 'UTC'))::date;
$$;
create function app.local_day(ts timestamptz) returns date language sql stable security definer set search_path = '' as $$
  select (ts at time zone coalesce((select timezone from public.settings where id = 1), 'UTC'))::date;
$$;
create function app.next_no(p text) returns text language plpgsql security definer set search_path = '' as $$
declare n bigint; s public.settings;
begin
  select * into s from public.settings where id = 1;
  insert into app.counters(prefix, last_no) values (p, 1)
  on conflict (prefix) do update set last_no = app.counters.last_no + 1 returning last_no into n;
  return coalesce(nullif(s.prefixes->>p, ''), p) || s.number_separator || lpad(n::text, greatest(s.number_length, length(n::text)), '0');
end $$;
create function app.acct(k text) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare a uuid;
begin
  select id into a from public.accounts where system_key = k;
  if a is null then raise exception 'Ledger account % is missing', k; end if;
  return a;
end $$;

-- Posts one balanced entry. Lines: [{"a": account id, "d": debit, "c": credit}]. Negative amounts switch side.
create function app.post(p_date date, p_kind text, p_ref_type text, p_ref uuid, p_memo text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e uuid; l jsonb; v numeric; tot numeric := 0; any_line boolean := false;
begin
  insert into public.journal_entries(entry_date, kind, ref_type, ref_id, memo, created_by)
  values (p_date, p_kind, p_ref_type, p_ref, p_memo, auth.uid()) returning id into e;
  for l in select * from jsonb_array_elements(p_lines) loop
    v := round(coalesce((l->>'d')::numeric, 0) - coalesce((l->>'c')::numeric, 0), 2);
    tot := tot + v;
    if v <> 0 then
      any_line := true;
      insert into public.journal_lines(entry_id, account_id, debit, credit)
      values (e, (l->>'a')::uuid, greatest(v, 0), greatest(-v, 0));
    end if;
  end loop;
  if tot <> 0 then raise exception 'Ledger entry does not balance (%)', tot; end if;
  if not any_line then delete from public.journal_entries where id = e; return null; end if;
  return e;
end $$;

-- Every stock change goes through here.
create function app.move_stock(p_product uuid, p_wh uuid, p_qty numeric, p_kind text, p_ref_type text, p_ref uuid, p_no text, p_cost numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare q numeric; nm text; w text;
begin
  if p_qty = 0 then return; end if;
  insert into public.stock_levels(product_id, warehouse_id, qty) values (p_product, p_wh, p_qty)
  on conflict (product_id, warehouse_id) do update set qty = public.stock_levels.qty + excluded.qty
  returning qty into q;
  if q < 0 and p_qty < 0 and not (select allow_negative_stock from public.settings where id = 1) then
    select name into nm from public.products where id = p_product;
    select name into w from public.warehouses where id = p_wh;
    raise exception 'Not enough stock of % in % (only % left).', nm, w, trim_scale(q - p_qty) using errcode = 'P0001';
  end if;
  insert into public.stock_movements(product_id, warehouse_id, qty, kind, ref_type, ref_id, ref_no, unit_cost, created_by)
  values (p_product, p_wh, p_qty, p_kind, p_ref_type, p_ref, p_no, p_cost, auth.uid());
end $$;

create function app.auto_discount(p_product uuid, p_customer uuid default null) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(p.discount_pct, coalesce((select max(percent) from public.discount_plans where active and p_customer = any(customer_ids)), 0), coalesce((
    select max(d.percent) from public.discounts d
    where d.active and (d.customer_group is null or d.customer_group = (select customer_group from public.customers where id = p_customer)) and d.starts_on <= app.today() and (d.ends_on is null or d.ends_on >= app.today())
      and (d.applies_to = 'all'
        or (d.applies_to = 'brand' and d.brand_id = p.brand_id)
        or (d.applies_to = 'category' and (d.category_id = p.category_id
             or d.category_id = (select c.parent_id from public.categories c where c.id = p.category_id))))), 0))
  from public.products p where p.id = p_product;
$$;

-- One place that prices a cart. The browser shows the same sums but these are the ones saved.
create function app.price_cart(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  i jsonb; pr record; lines jsonb := '[]'; ln jsonb;
  v_qty numeric; v_price numeric; v_pct numeric; v_auto numeric; v_gross numeric; v_disc numeric; v_net numeric;
  s_gross numeric := 0; s_disc numeric := 0; s_net numeric := 0; s_tax numeric := 0; s_total numeric := 0;
  man numeric := coalesce((p->>'discount')::numeric, 0);
  cp public.coupons; cp_amt numeric := 0; eligible numeric := 0; cust uuid := nullif(p->>'customer_id','')::uuid;
  run numeric := 0; prev numeric := 0; erun numeric := 0; eprev numeric := 0; v numeric; share numeric; base numeric; tx numeric; rate numeric;
  out_lines jsonb := '[]'; can_edit boolean := app.has_perm('sales.discount'); rnd numeric := (select round_to from public.settings where id = 1); off_ numeric := 0;
begin
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one product.'; end if;
  if man < 0 then raise exception 'Discount cannot be negative.'; end if;
  if man > 0 and not can_edit then raise exception 'You do not have permission to give discounts.' using errcode='42501'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    select x.*, coalesce(t.rate, 0) as rate, coalesce(u.allow_decimal, false) as dec into pr
    from public.products x left join public.taxes t on t.id = x.tax_id left join public.units u on u.id = x.unit_id
    where x.id = (i->>'product_id')::uuid;
    if not found then raise exception 'A product in this order no longer exists.'; end if;
    if pr.status <> 'active' then raise exception '% is not for sale right now.', pr.name; end if;
    v_qty := round((i->>'qty')::numeric, 3);
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity of % must be more than zero.', pr.name; end if;
    if not pr.dec and v_qty <> trunc(v_qty) then raise exception '% is sold in whole units.', pr.name; end if;
    v_price := round(coalesce(nullif(i->>'unit_price','')::numeric, pr.sell_price), 2);
    v_auto := app.auto_discount(pr.id, cust);
    v_pct := round(coalesce(nullif(i->>'discount_pct','')::numeric, v_auto), 2);
    if v_price < 0 or v_pct < 0 or v_pct > 100 then raise exception 'Check the price and discount of %.', pr.name; end if;
    if (v_price <> pr.sell_price or v_pct > v_auto) and not can_edit then
      raise exception 'You do not have permission to change prices or discounts.' using errcode='42501';
    end if;
    v_gross := round(v_qty * v_price, 2); v_disc := round(v_gross * v_pct / 100, 2); v_net := v_gross - v_disc;
    s_gross := s_gross + v_gross; s_disc := s_disc + v_disc; s_net := s_net + v_net;
    lines := lines || jsonb_build_array(jsonb_build_object('product_id', pr.id, 'name', pr.name || coalesce(' - ' || pr.variant_label, ''), 'sku', pr.sku,
      'qty', v_qty, 'unit_price', v_price, 'discount_pct', v_pct, 'discount', v_disc, 'after', v_net, 'rate', pr.rate, 'incl', pr.tax_inclusive, 'cost', pr.cost_price));
  end loop;
  if man > s_net then raise exception 'The discount is more than the order.'; end if;

  if nullif(btrim(p->>'coupon_code'), '') is not null then
    select * into cp from public.coupons where code = upper(btrim(p->>'coupon_code'));
    if not found or not cp.active then raise exception 'That coupon code is not valid.'; end if;
    if cp.starts_on > app.today() then raise exception 'That coupon has not started yet.'; end if;
    if cp.ends_on < app.today() then raise exception 'That coupon has expired.'; end if;
    if cp.usage_limit is not null and (select count(*) from public.coupon_uses where coupon_id = cp.id) >= cp.usage_limit then raise exception 'That coupon has been used up.'; end if;
    if cp.once_per_customer then
      if cust is null then raise exception 'Choose a customer to use this coupon.'; end if;
      if exists (select 1 from public.coupon_uses where coupon_id = cp.id and customer_id = cust) then raise exception 'This customer has already used that coupon.'; end if;
    end if;
    if s_net < cp.min_total then raise exception 'That coupon needs an order of at least %.', cp.min_total; end if;
    for ln in select * from jsonb_array_elements(lines) loop
      if cardinality(cp.product_ids) = 0 or (ln->>'product_id')::uuid = any(cp.product_ids) then eligible := eligible + (ln->>'after')::numeric; end if;
    end loop;
    if eligible = 0 then raise exception 'That coupon does not cover these products.'; end if;
    cp_amt := case when cp.kind = 'percent' then round(eligible * cp.value / 100, 2) else least(cp.value, eligible) end;
    cp_amt := least(cp_amt, floor(eligible * (1 - man / s_net) * 100) / 100);
  end if;

  -- the manual discount is spread over every line, the coupon only over the products it covers
  for ln in select * from jsonb_array_elements(lines) loop
    v_net := (ln->>'after')::numeric; rate := (ln->>'rate')::numeric;
    run := run + v_net;
    share := case when s_net = 0 then 0 else round(man * run / s_net, 2) - prev end;
    prev := prev + share;
    if cp_amt > 0 and (cardinality(cp.product_ids) = 0 or (ln->>'product_id')::uuid = any(cp.product_ids)) then
      erun := erun + v_net;
      v := round(cp_amt * erun / eligible, 2) - eprev;
      eprev := eprev + v; share := share + v;
    end if;
    base := v_net - share;
    if (ln->>'incl')::boolean then
      tx := round(base * rate / (100 + rate), 2);
      out_lines := out_lines || jsonb_build_array(ln || jsonb_build_object('net', base - tx, 'tax', tx, 'total', base));
      s_tax := s_tax + tx; s_total := s_total + base;
    else
      tx := round(base * rate / 100, 2);
      out_lines := out_lines || jsonb_build_array(ln || jsonb_build_object('net', base, 'tax', tx, 'total', base + tx));
      s_tax := s_tax + tx; s_total := s_total + base + tx;
    end if;
  end loop;
  if rnd > 0 then off_ := round(s_total / rnd) * rnd - s_total; s_total := s_total + off_; end if;
  return jsonb_build_object('lines', out_lines, 'round_off', off_, 'gross', s_gross, 'item_discount', s_disc, 'discount', man, 'coupon_id', cp.id,
    'coupon_code', cp.code, 'coupon_discount', cp_amt, 'tax', s_tax, 'total', s_total);
end $$;

-- Takes a payment for a sale or pays a supplier. Caller checks permission.
create function app.pay(p_sale uuid, p_purchase uuid, p jsonb) returns numeric
language plpgsql security definer set search_path = '' as $$
declare s public.sales; b public.purchases; a public.accounts; g public.gift_cards; due numeric; amt numeric; d date := coalesce(nullif(p->>'paid_on','')::date, app.today()); pid uuid; gcode text := nullif(upper(btrim(p->>'gift_card_code')),''); pts int; lv numeric;
begin
  if p_sale is not null then
    select * into s from public.sales where id = p_sale for update;
    if not found or s.status = 'void' then raise exception 'This sale is not open.'; end if;
    due := s.total - s.returned - s.paid;
  else
    select * into b from public.purchases where id = p_purchase for update;
    if not found or b.status <> 'received' then raise exception 'Receive the goods before you record a payment.'; end if;
    due := b.total - b.returned - b.paid;
  end if;
  amt := case when coalesce((p->>'settle')::boolean, false) then due else round((p->>'amount')::numeric, 2) end;
  if due <= 0 then return 0; end if;
  if amt is null or amt <= 0 then raise exception 'Enter an amount.'; end if;
  if amt > due then raise exception 'The amount is more than what is due (%).', due; end if;
  if gcode is not null then
    if p_sale is null then raise exception 'Gift cards cannot pay a supplier.'; end if;
    select * into g from public.gift_cards where upper(code) = gcode for update;
    if not found or not g.active then raise exception 'That gift card is not valid.'; end if;
    if g.expires_on < app.today() then raise exception 'That gift card has expired.'; end if;
    if g.balance < amt then raise exception 'That gift card only has % left.', g.balance; end if;
    update public.gift_cards set balance = balance - amt where id = g.id;
    insert into public.payments(direction, sale_id, gift_card_id, method, amount, reference, paid_on, created_by)
    values ('in', p_sale, g.id, 'Gift card', amt, g.code, d, auth.uid()) returning id into pid;
    perform app.post(d, 'payment', 'sale', p_sale, 'Gift card payment ' || s.number, jsonb_build_array(
      jsonb_build_object('a', app.acct('gift_cards'), 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
  elsif coalesce((p->>'points')::boolean, false) then
    if p_sale is null or s.customer_id is null then raise exception 'Points belong to a customer. Choose one first.'; end if;
    select loyalty_value into lv from public.settings where id = 1 and loyalty_spend > 0;
    if not found then raise exception 'Loyalty points are switched off.'; end if;
    perform 1 from public.customers where id = s.customer_id for update;
    pts := ceil(amt / lv);
    if pts > (select coalesce(sum(points), 0) from public.loyalty_entries where customer_id = s.customer_id) then raise exception 'This customer does not have enough points.'; end if;
    insert into public.loyalty_entries(customer_id, sale_id, points, note) values (s.customer_id, p_sale, -pts, 'Used on ' || s.number);
    insert into public.payments(direction, sale_id, points, method, amount, paid_on, created_by) values ('in', p_sale, pts, 'Points', amt, d, auth.uid()) returning id into pid;
    perform app.post(d, 'payment', 'sale', p_sale, 'Paid with points ' || s.number, jsonb_build_array(jsonb_build_object('a', app.acct('loyalty'), 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
  else
    select * into a from public.accounts where id = nullif(p->>'account_id','')::uuid and money_kind is not null and active;
    if not found then raise exception 'Choose how it is paid.'; end if;
    insert into public.payments(direction, sale_id, purchase_id, account_id, method, amount, reference, paid_on, created_by)
    values (case when p_sale is null then 'out' else 'in' end, p_sale, p_purchase, a.id, a.name, amt, nullif(p->>'reference',''), d, auth.uid()) returning id into pid;
    if p_sale is not null then
      perform app.post(d, 'payment', 'sale', p_sale, 'Payment for ' || s.number, jsonb_build_array(jsonb_build_object('a', a.id, 'd', amt), jsonb_build_object('a', app.acct('receivable'), 'c', amt)));
    else
      perform app.post(d, 'payment', 'purchase', p_purchase, 'Payment for ' || b.number, jsonb_build_array(jsonb_build_object('a', app.acct('payable'), 'd', amt), jsonb_build_object('a', a.id, 'c', amt)));
    end if;
  end if;
  if p_sale is not null then update public.sales set paid = paid + amt where id = p_sale;
  else update public.purchases set paid = paid + amt where id = p_purchase; end if;
  return amt;
end $$;

-- Gives money back to a customer (sale) or records money back from a supplier (purchase).
create function app.refund(p_sale uuid, p_purchase uuid, p_account uuid, p_amt numeric, p_date date, p_no text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.accounts;
begin
  if p_amt <= 0 then return; end if;
  select * into a from public.accounts where id = p_account and money_kind is not null and active;
  if not found then raise exception 'Choose the account for the refund of %.', p_amt; end if;
  insert into public.payments(direction, sale_id, purchase_id, account_id, method, amount, reference, paid_on, created_by)
  values (case when p_sale is null then 'in' else 'out' end, p_sale, p_purchase, a.id, a.name, p_amt, p_no, p_date, auth.uid());
  if p_sale is not null then
    update public.sales set paid = paid - p_amt where id = p_sale;
    perform app.post(p_date, 'refund', 'sale', p_sale, 'Refund ' || p_no, jsonb_build_array(jsonb_build_object('a', app.acct('receivable'), 'd', p_amt), jsonb_build_object('a', a.id, 'c', p_amt)));
  else
    update public.purchases set paid = paid - p_amt where id = p_purchase;
    perform app.post(p_date, 'refund', 'purchase', p_purchase, 'Supplier refund ' || p_no, jsonb_build_array(jsonb_build_object('a', a.id, 'd', p_amt), jsonb_build_object('a', app.acct('payable'), 'c', p_amt)));
  end if;
end $$;

-- ---------- triggers ----------
create function app.on_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare first_user boolean;
begin
  perform pg_advisory_xact_lock(727001);
  select not exists (select 1 from public.profiles) into first_user;
  if not first_user and not (select signup_open from public.settings where id = 1) then raise exception 'New accounts are closed. Ask an admin.'; end if;
  insert into public.profiles(id, full_name, email, role_id, status)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), new.email,
    case when first_user then (select id from public.roles where permissions @> array['*'] order by created_at limit 1) end,
    case when first_user then 'active' else 'pending' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function app.on_new_user();

-- Editing a product's cost revalues what is on the shelf, so the ledger and stock value agree.
create function app.on_product_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare q numeric; diff numeric;
begin
  new.updated_at := now();
  if new.cost_price <> old.cost_price and coalesce(current_setting('app.costing', true), '') <> 'on' then
    select coalesce(sum(qty), 0) into q from public.stock_levels where product_id = new.id;
    diff := round(q * new.cost_price, 2) - round(q * old.cost_price, 2);
    if diff <> 0 then
      perform app.post(app.today(), 'revaluation', 'product', new.id, 'Cost change: ' || new.name, jsonb_build_array(
        jsonb_build_object('a', app.acct('inventory'), 'd', diff), jsonb_build_object('a', app.acct('stock_adjust'), 'c', diff)));
    end if;
  end if;
  return new;
end $$;
create trigger product_change before update on public.products for each row execute function app.on_product_change();

create function app.on_category_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is not null and (exists (select 1 from public.categories where id = new.parent_id and parent_id is not null)
     or exists (select 1 from public.categories where parent_id = new.id)) then
    raise exception 'A sub category must sit directly under a main category.';
  end if;
  return new;
end $$;
create trigger category_change before insert or update on public.categories for each row execute function app.on_category_change();

create function app.on_account_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.system_key is not null then raise exception 'This account is needed by the system and cannot be deleted.'; end if;
    return old;
  end if;
  if old.system_key is distinct from new.system_key or old.type <> new.type then raise exception 'The type of an account cannot be changed.'; end if;
  if old.system_key is not null and not new.active then raise exception 'This account is needed by the system.'; end if;
  return new;
end $$;
create trigger account_change before update or delete on public.accounts for each row execute function app.on_account_change();
create function app.on_account_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare base int;
begin
  new.system_key := null;
  if nullif(btrim(new.code), '') is null then
    base := case new.type when 'asset' then 1100 when 'liability' then 2100 when 'equity' then 3100 when 'income' then 4100 else 5100 end;
    select greatest(base, coalesce(max(code::int), 0) + 1)::text into new.code from public.accounts where code ~ '^[0-9]{4}$' and code::int between base and base + 899;
  end if;
  return new;
end $$;

create function app.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb; act text := lower(tg_op);
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  if tg_op = 'UPDATE' and to_jsonb(old) - 'updated_at' = to_jsonb(new) - 'updated_at' then return null; end if;
  insert into public.activity_log(actor_id, action, entity, entity_id, label)
  values ((select id from public.profiles where id = auth.uid()), act, tg_table_name, r->>'id', coalesce(r->>'number', r->>'full_name', r->>'name', r->>'code', r->>'company_name'));
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['products','categories','brands','customers','suppliers','warehouses','stores','sales','sale_returns','quotations','purchases','purchase_returns','stock_adjustments','stock_transfers','coupons','gift_cards','discounts','finance_entries','money_transfers','accounts','employees','leaves','payroll','roles','settings','taxes','warranties','discount_plans','sales_targets','custom_fields','currencies','banned_ips'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
create trigger audit after insert or delete or update of full_name, email, phone, role_id, store_id, status on public.profiles for each row execute function app.audit();

create function app.on_settings() returns trigger language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  for v in select value from jsonb_each_text(new.prefixes) loop if v <> '' and v !~ '^[A-Z0-9]{1,6}$' then raise exception 'A prefix can have up to 6 capital letters and numbers.'; end if; end loop;
  if exists (select 1 from (select coalesce(nullif(new.prefixes->>k, ''), k) x from unnest(array['EXP','INC']) k) q group by x having count(*) > 1) then raise exception 'Expenses and income need different prefixes.'; end if;
  if (new.show_payment_qr or new.shop_upi) and new.shop_upi and new.upi_id is null then raise exception 'Enter your UPI ID to take UPI in the online shop.'; end if;
  if new.shop_enabled and not (new.shop_cod or new.shop_upi) then raise exception 'Choose at least one way to pay in the online shop.'; end if;
  return new;
end $$;
create trigger settings_check before insert or update on public.settings for each row execute function app.on_settings();
create function app.on_ban() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.address >>= app.my_ip() then raise exception 'That is the address you are using now. Blocking it would lock you out.'; end if;
  return new;
end $$;
create trigger ban_check before insert or update on public.banned_ips for each row execute function app.on_ban();
