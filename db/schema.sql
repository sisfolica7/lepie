-- Lepie cafe finance app schema. Money is whole rupiah (bigint). Rates are basis points (1000 = 10%).
-- Safe to run more than once.

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  cafe_name text not null default 'Lepie Teh Tarik Melaka',
  pbjt_rate_bps int not null default 1000,          -- restaurant tax (PBJT), 10%
  prices_include_tax boolean not null default true, -- menu prices already include PBJT
  pbjt_on_grab boolean not null default false,      -- count GrabFood sales toward PBJT
  pbjt_on_gofood boolean not null default false,
  grab_commission_bps int not null default 2000,    -- used only to estimate fees before the Grab report is imported
  gofood_commission_bps int not null default 2000,
  default_opening_cash bigint not null default 0
);
insert into settings (id) values (1) on conflict do nothing;

create table if not exists users (
  id serial primary key,
  name text not null unique,
  role text not null check (role in ('owner', 'cashier')),
  pin_hash text not null,
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id serial primary key,
  name text not null unique,
  sort int not null default 0
);

create table if not exists menu_items (
  id serial primary key,
  category_id int references categories(id) on delete set null,
  name text not null,
  price_instore bigint not null check (price_instore >= 0),
  price_grab bigint not null check (price_grab >= 0),
  price_gofood bigint check (price_gofood >= 0),   -- null = same as Grab price
  active boolean not null default true,
  sort int not null default 0
);

-- Orders entered on the cashier screen.
create table if not exists orders (
  id serial primary key,
  created_at timestamptz not null default now(),
  business_date date not null,
  channel text not null check (channel in ('dine_in', 'takeaway', 'grabfood', 'gofood')),
  payment text not null check (payment in ('cash', 'qris', 'transfer', 'grab', 'gofood')),
  subtotal bigint not null,
  tax bigint not null default 0,
  total bigint not null,
  note text,
  cashier_id int references users(id),
  voided boolean not null default false,
  voided_by int references users(id),
  voided_at timestamptz
);
create index if not exists orders_date_idx on orders (business_date);

create table if not exists order_items (
  id serial primary key,
  order_id int not null references orders(id) on delete cascade,
  menu_item_id int references menu_items(id) on delete set null,
  name text not null,
  qty int not null check (qty > 0),
  unit_price bigint not null,
  line_total bigint not null
);
create index if not exists order_items_order_idx on order_items (order_id);

create table if not exists grab_imports (
  id serial primary key,
  filename text not null,
  imported_at timestamptz not null default now(),
  imported_by int references users(id),
  rows_total int not null,
  rows_new int not null
);

-- One row per transaction in the GrabMerchant report ("Transaksi" sheet).
create table if not exists grab_transactions (
  id serial primary key,
  transaction_id text not null unique,     -- ID transaksi
  order_id text,                           -- ID pesanan panjang
  short_order_id text,                     -- ID pesanan pendek, e.g. GF-113
  created_at timestamptz not null,         -- Tanggal dibuat
  business_date date not null,
  service text not null,                   -- Jenis: GrabFood / GrabMart
  category text not null,                  -- Kategori: Pembayaran, Pengembalian dana, Penyesuaian...
  status text not null,
  order_value bigint not null default 0,   -- Jumlah
  net_sales bigint not null default 0,     -- Penjualan bersih
  commission bigint not null default 0,    -- Biaya jasa (positive number)
  other_fees bigint not null default 0,    -- every other deduction (positive number)
  payout bigint not null default 0,        -- Total
  payout_id text,                          -- ID pencairan dana
  transfer_at text,                        -- Tanggal transfer, as written in the report
  cancel_reason text,
  import_id int references grab_imports(id) on delete set null
);
create index if not exists grab_tx_date_idx on grab_transactions (business_date);

create table if not exists gofood_daily (
  business_date date primary key,
  orders_count int not null default 0,
  gross bigint not null,                   -- what customers paid
  commission bigint not null default 0,
  payout bigint not null,                  -- what GoFood pays out
  note text,
  updated_by int references users(id),
  updated_at timestamptz not null default now()
);

create table if not exists expenses (
  id serial primary key,
  expense_date date not null,
  category text not null,
  description text not null,
  amount bigint not null check (amount > 0),
  paid_from text not null check (paid_from in ('cash_drawer', 'bank', 'owner')),
  created_by int references users(id),
  created_at timestamptz not null default now()
);
create index if not exists expenses_date_idx on expenses (expense_date);

create table if not exists cash_closings (
  business_date date primary key,
  opening_cash bigint not null,
  cash_sales bigint not null,
  cash_expenses bigint not null,
  expected_cash bigint not null,
  counted_cash bigint not null,
  difference bigint not null,
  note text,
  closed_by int references users(id),
  closed_at timestamptz not null default now()
);

-- Supabase exposes the public schema through its Data API. The app connects directly as the database owner,
-- which bypasses row-level security, so turning it on with no policies blocks that API without affecting the app.
do $$
declare t text;
begin
  foreach t in array array['settings','users','categories','menu_items','orders','order_items','grab_imports',
                           'grab_transactions','gofood_daily','expenses','cash_closings'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
