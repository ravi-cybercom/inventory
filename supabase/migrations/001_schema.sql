-- Inventory POS: tables
create schema if not exists app;

-- ---------- access ----------
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  permissions text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text, email text, address text,
  warehouse_id uuid,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role_id uuid references public.roles(id),
  store_id uuid references public.stores(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  avatar_url text,
  prefs jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ---------- settings and master data ----------
create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  contact_name text, phone text, address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.stores add constraint stores_warehouse_fk foreign key (warehouse_id) references public.warehouses(id);

create table public.settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'My Store',
  legal_name text, address text, phone text, email text,
  tax_label text not null default 'GSTIN',
  tax_number text,
  currency_code text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  invoice_footer text default 'Thank you for your purchase.',
  default_warehouse_id uuid references public.warehouses(id) on delete set null,
  allow_negative_stock boolean not null default false,
  shop_enabled boolean not null default false,
  late_grace_minutes int not null default 10 check (late_grace_minutes >= 0),
  logo_url text, website text,
  -- how things are written
  date_format text not null default 'D MMM YYYY' check (date_format in ('D MMM YYYY','DD/MM/YYYY','MM/DD/YYYY','YYYY-MM-DD','D MMMM YYYY')),
  time_format text not null default '12' check (time_format in ('12','24')),
  week_start int not null default 1 check (week_start in (0,1,6)),
  language text not null default 'en', language_switch boolean not null default true,
  second_currency uuid,
  -- document numbers, for example {"INV":"SAL"}
  prefixes jsonb not null default '{}', number_length int not null default 5 check (number_length between 3 and 8), number_separator text not null default '-' check (number_separator in ('-','/','')),
  -- parts of the menu that are switched off, for example {"hr":false}
  modules jsonb not null default '{}',
  -- invoices and receipts
  invoice_template text not null default 'classic' check (invoice_template in ('classic','modern','compact')),
  invoice_due_days int not null default 0 check (invoice_due_days between 0 and 365), invoice_terms text,
  show_tax boolean not null default true, show_payment_qr boolean not null default true, upi_id text check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$'),
  receipt_size text not null default '80mm' check (receipt_size in ('58mm','80mm','A4')), receipt_copies int not null default 1 check (receipt_copies between 1 and 5), receipt_font text not null default 'normal' check (receipt_font in ('small','normal','large')), receipt_barcode boolean not null default false,
  -- the sales counter
  pos_layout text not null default 'grid' check (pos_layout in ('grid','list','left','tiles','quick')), pos_show_stock boolean not null default true, pos_sound boolean not null default true, pos_shortcuts boolean not null default true,
  pos_after text not null default 'receipt' check (pos_after in ('receipt','print','stay')), hold_limit int not null default 20 check (hold_limit between 1 and 100), pos_customer_id uuid, pos_account_id uuid,
  round_to numeric(6,2) not null default 0 check (round_to in (0, 0.05, 0.10, 0.50, 1, 5, 10)),
  loyalty_spend numeric(12,2) not null default 0 check (loyalty_spend >= 0), loyalty_value numeric(12,2) not null default 1 check (loyalty_value > 0),
  -- access
  idle_minutes int not null default 0 check (idle_minutes in (0,5,15,30,60,240)), signup_open boolean not null default true, google_sign_in boolean not null default false,
  maintenance boolean not null default false, maintenance_message text,
  -- the public website
  coming_soon boolean not null default false, coming_soon_text text, coming_soon_date date, cookie_notice boolean not null default false, cookie_text text, show_pricing boolean not null default false,
  shop_cod boolean not null default true, shop_upi boolean not null default false,
  updated_at timestamptz not null default now()
);
create table app.counters (prefix text primary key, last_no bigint not null default 0);

create table public.taxes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  rate numeric(6,3) not null check (rate >= 0 and rate <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.units (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  short_name text not null,
  allow_decimal boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  parent_id uuid references public.categories(id) on delete restrict,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);
create unique index categories_name_uq on public.categories (lower(name), coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid));
create table public.attributes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  options text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.warranties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  duration int not null check (duration > 0),
  period text not null default 'months' check (period in ('days','months','years')),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  sku text not null unique,
  barcode text unique,
  description text,
  category_id uuid references public.categories(id) on delete restrict,
  brand_id uuid references public.brands(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  tax_id uuid references public.taxes(id) on delete restrict,
  tax_inclusive boolean not null default false,
  cost_price numeric(14,4) not null default 0 check (cost_price >= 0),
  sell_price numeric(14,2) not null default 0 check (sell_price >= 0),
  discount_pct numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  min_qty numeric(14,3) not null default 0 check (min_qty >= 0),
  expiry_date date,
  image_url text,
  tags text[] not null default '{}',
  status text not null default 'active' check (status in ('active','draft','archived')),
  parent_id uuid references public.products(id) on delete set null,
  variant_label text,
  warranty_id uuid references public.warranties(id) on delete set null,
  custom jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products(category_id);
create index products_brand_idx on public.products(brand_id);
create index products_parent_idx on public.products(parent_id);

-- ---------- people ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  phone text, email text, address text, city text, tax_number text, notes text,
  customer_group text not null default 'Retail' check (customer_group in ('Retail','Wholesale','VIP')),
  birthday date,
  custom jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  contact_name text, phone text, email text, address text, city text, tax_number text, notes text,
  custom jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- double-entry ledger ----------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  type text not null check (type in ('asset','liability','equity','income','expense')),
  money_kind text check (money_kind in ('cash','bank','card','upi')),
  system_key text unique,
  reference text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (money_kind is null or type = 'asset')
);
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  kind text not null,
  ref_type text, ref_id uuid,
  memo text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index journal_ref_idx on public.journal_entries(ref_type, ref_id);
create index journal_date_idx on public.journal_entries(entry_date);
create table public.journal_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.journal_entries(id) on delete cascade,
  account_id uuid not null references public.accounts(id),
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  check (debit = 0 or credit = 0)
);
create index journal_lines_account_idx on public.journal_lines(account_id);
create index journal_lines_entry_idx on public.journal_lines(entry_id);

-- ---------- stock ----------
create table public.stock_levels (
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  qty numeric(14,3) not null default 0,
  primary key (product_id, warehouse_id)
);
create table public.stock_movements (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  qty numeric(14,3) not null check (qty <> 0),
  kind text not null,
  ref_type text, ref_id uuid, ref_no text,
  unit_cost numeric(14,4) not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_mov_product_idx on public.stock_movements(product_id, created_at desc);
create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  product_id uuid not null references public.products(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  direction text not null check (direction in ('addition','subtraction')),
  qty numeric(14,3) not null check (qty > 0),
  reason text not null,
  adjust_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  from_id uuid not null references public.warehouses(id) on delete restrict,
  to_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','in_transit','completed','cancelled')),
  transfer_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);
create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null default 0
);

-- ---------- promotions ----------
create table public.discounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  applies_to text not null default 'all' check (applies_to in ('all','category','brand')),
  category_id uuid references public.categories(id) on delete cascade,
  brand_id uuid references public.brands(id) on delete cascade,
  customer_group text check (customer_group in ('Retail','Wholesale','VIP')),
  starts_on date not null default current_date,
  ends_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (applies_to <> 'category' or category_id is not null),
  check (applies_to <> 'brand' or brand_id is not null)
);
-- customers who always get the same percentage off
create table public.discount_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  customer_ids uuid[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique check (code = upper(btrim(code)) and code <> ''),
  kind text not null default 'percent' check (kind in ('percent','fixed')),
  value numeric(14,2) not null check (value > 0),
  min_total numeric(14,2) not null default 0,
  usage_limit int check (usage_limit > 0),
  once_per_customer boolean not null default false,
  product_ids uuid[] not null default '{}',
  starts_on date not null default current_date,
  ends_on date,
  active boolean not null default true,
  description text,
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);
create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  balance numeric(14,2) not null check (balance >= 0),
  issued_on date not null,
  expires_on date,
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- sales ----------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  client_id uuid unique,
  source text not null default 'pos' check (source in ('pos','invoice','online')),
  status text not null default 'completed' check (status in ('completed','void')),
  customer_id uuid references public.customers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  store_id uuid references public.stores(id) on delete set null,
  sale_date date not null,
  due_date date,
  gross numeric(14,2) not null default 0,
  item_discount numeric(14,2) not null default 0,
  order_discount numeric(14,2) not null default 0,
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text,
  coupon_discount numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  round_off numeric(6,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid numeric(14,2) not null default 0,
  returned numeric(14,2) not null default 0,
  custom jsonb not null default '{}',
  delivery_status text not null default 'none' check (delivery_status in ('none','pending','packed','shipped','delivered')),
  delivery_address text,
  delivery_staff_id uuid references public.profiles(id) on delete set null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index sales_date_idx on public.sales(sale_date);
create index sales_customer_idx on public.sales(customer_id);
create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  sku text,
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  discount_pct numeric(5,2) not null default 0,
  discount numeric(14,2) not null default 0,
  tax_rate numeric(6,3) not null default 0,
  net numeric(14,2) not null,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null,
  cost_price numeric(14,4) not null default 0,
  warranty_until date,
  returned_qty numeric(14,3) not null default 0
);
create index sale_items_sale_idx on public.sale_items(sale_id);
create index sale_items_product_idx on public.sale_items(product_id);
create table public.coupon_uses (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  sale_id uuid not null unique references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null
);
create table public.held_orders (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  cart jsonb not null,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  customer_id uuid references public.customers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined','converted')),
  quote_date date not null,
  valid_until date,
  items jsonb not null default '[]',
  discount numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  note text,
  sale_id uuid references public.sales(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  sale_id uuid not null references public.sales(id) on delete restrict,
  return_date date not null,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  refunded numeric(14,2) not null default 0,
  restock boolean not null default true,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sale_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  total numeric(14,2) not null
);

-- ---------- purchases ----------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','sent','approved','received','cancelled')),
  order_date date not null,
  expected_date date,
  received_date date,
  supplier_ref text,
  discount numeric(14,2) not null default 0 check (discount >= 0),
  shipping numeric(14,2) not null default 0 check (shipping >= 0),
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid numeric(14,2) not null default 0,
  returned numeric(14,2) not null default 0,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  unit_cost numeric(14,4) not null check (unit_cost >= 0),
  tax_rate numeric(6,3) not null default 0,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  landed numeric(14,2) not null default 0,
  returned_qty numeric(14,3) not null default 0
);
create index purchase_items_idx on public.purchase_items(purchase_id);
create table public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  purchase_id uuid not null references public.purchases(id) on delete restrict,
  return_date date not null,
  net numeric(14,2) not null default 0,
  tax numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  refunded numeric(14,2) not null default 0,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.purchase_returns(id) on delete cascade,
  purchase_item_id uuid not null references public.purchase_items(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty numeric(14,3) not null check (qty > 0),
  total numeric(14,2) not null
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('in','out')),
  sale_id uuid references public.sales(id) on delete restrict,
  purchase_id uuid references public.purchases(id) on delete restrict,
  account_id uuid references public.accounts(id) on delete restrict,
  gift_card_id uuid references public.gift_cards(id) on delete restrict,
  points int check (points > 0),
  method text not null,
  amount numeric(14,2) not null check (amount > 0),
  reference text,
  paid_on date not null,
  voided boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((sale_id is null) <> (purchase_id is null)),
  check (num_nonnulls(account_id, gift_card_id, points) = 1)
);
create index payments_sale_idx on public.payments(sale_id);
create index payments_purchase_idx on public.payments(purchase_id);

-- ---------- finance entries ----------
create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  kind text not null check (kind in ('expense','income')),
  category_id uuid not null references public.accounts(id) on delete restrict,
  account_id uuid not null references public.accounts(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  entry_date date not null,
  payee text,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.money_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  from_id uuid not null references public.accounts(id) on delete restrict,
  to_id uuid not null references public.accounts(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  transfer_date date not null,
  note text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);

-- ---------- HR ----------
create table public.departments (id uuid primary key default gen_random_uuid(), name text not null unique, description text, active boolean not null default true, created_at timestamptz not null default now());
create table public.designations (id uuid primary key default gen_random_uuid(), name text not null unique, department_id uuid references public.departments(id) on delete set null, active boolean not null default true, created_at timestamptz not null default now());
create table public.shifts (id uuid primary key default gen_random_uuid(), name text not null unique, starts_at time not null, ends_at time not null, active boolean not null default true, created_at timestamptz not null default now());
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (btrim(name) <> ''),
  phone text, email text, address text,
  department_id uuid references public.departments(id) on delete set null,
  designation_id uuid references public.designations(id) on delete set null,
  shift_id uuid references public.shifts(id) on delete set null,
  user_id uuid unique references public.profiles(id) on delete set null,
  birth_date date,
  gender text check (gender in ('female','male','other')),
  join_date date,
  salary numeric(14,2) not null default 0 check (salary >= 0),
  sales_target numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now()
);
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  day date not null,
  status text not null default 'present' check (status in ('present','late','half_day','absent','leave')),
  check_in timestamptz, check_out timestamptz,
  break_started timestamptz,
  break_minutes int not null default 0 check (break_minutes >= 0),
  note text,
  unique (employee_id, day),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create table public.leave_types (id uuid primary key default gen_random_uuid(), name text not null unique, days_per_year int not null default 0, paid boolean not null default true, active boolean not null default true, created_at timestamptz not null default now());
create table public.leaves (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete restrict,
  from_date date not null, to_date date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create table public.holidays (id uuid primary key default gen_random_uuid(), name text not null, from_date date not null, to_date date not null, note text, created_at timestamptz not null default now(), check (to_date >= from_date));
create table public.payroll (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  employee_id uuid not null references public.employees(id) on delete restrict,
  month date not null check (extract(day from month) = 1),
  basic numeric(14,2) not null default 0,
  allowances jsonb not null default '[]',
  deductions jsonb not null default '[]',
  gross numeric(14,2) not null default 0,
  deducted numeric(14,2) not null default 0,
  net numeric(14,2) not null default 0,
  unpaid_days numeric(6,1) not null default 0,
  status text not null default 'pending' check (status in ('pending','paid')),
  account_id uuid references public.accounts(id),
  paid_on date,
  created_at timestamptz not null default now(),
  unique (employee_id, month)
);

-- ---------- team tools ----------
create table public.todos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, title text not null, due_date date, priority text not null default 'normal' check (priority in ('low','normal','high')), tag text not null default 'Work', trashed boolean not null default false, done boolean not null default false, created_at timestamptz not null default now());
create table public.notes (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, title text not null, body text, category text not null default 'Personal', colour text not null default 'blue', pinned boolean not null default false, starred boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.calendar_events (id uuid primary key default gen_random_uuid(), title text not null, starts_on date not null, ends_on date not null, colour text not null default 'blue', note text, created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), check (ends_on >= starts_on));
create table public.chat_messages (id bigint generated always as identity primary key, sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade, recipient_id uuid references public.profiles(id) on delete cascade, body text not null check (btrim(body) <> '' and length(body) <= 4000), created_at timestamptz not null default now());
create index chat_idx on public.chat_messages(created_at desc);
create table public.activity_log (id bigint generated always as identity primary key, actor_id uuid references public.profiles(id) on delete set null, action text not null, entity text not null, entity_id text, label text, created_at timestamptz not null default now());
create index activity_idx on public.activity_log(created_at desc);

-- ---------- loyalty points, sales targets, extra fields ----------
create table public.loyalty_entries (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete cascade,
  points int not null check (points <> 0),
  note text not null,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index loyalty_customer_idx on public.loyalty_entries(customer_id);
create table public.sales_targets (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (store_id, month)
);
create table public.custom_fields (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('product','customer','supplier','sale')),
  name text not null check (btrim(name) <> ''),
  type text not null default 'text' check (type in ('text','number','date','select','checkbox')),
  options text[] not null default '{}',
  required boolean not null default false,
  default_value text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (module, name),
  check (type <> 'select' or cardinality(options) > 0)
);
create table public.currencies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z]{3}$'),
  name text not null,
  rate numeric(18,6) not null check (rate > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.banned_ips (
  id uuid primary key default gen_random_uuid(),
  address cidr not null unique,
  reason text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
