-- =====================================================
-- QUANT TRADING JOURNAL
-- SUPABASE DATABASE
-- =====================================================

-- =====================================================
-- 1. TRADES AND INVESTMENTS TABLE
-- =====================================================

create table if not exists public.trades (

    id uuid primary key default gen_random_uuid(),

    user_id uuid not null
        references auth.users(id)
        on delete cascade,

    record_type text not null default 'trade'
        check (
            record_type in ('trade', 'investment')
        ),

    category text not null default 'Intraday',

    market_type text not null default 'Equity',

    instrument text not null,

    side text not null default 'BUY'
        check (
            side in ('BUY', 'SELL')
        ),

    option_type text,

    strike_price numeric,

    expiry_date date,

    lots numeric,

    lot_size numeric,

    quantity numeric not null default 0
        check (quantity >= 0),

    entry_price numeric not null default 0
        check (entry_price >= 0),

    exit_price numeric,

    stop_loss numeric,

    target_price numeric,

    break_even numeric,

    entry_time timestamptz not null default now(),

    exit_time timestamptz,

    status text not null default 'open'
        check (
            status in ('open', 'closed')
        ),

    strategy text,

    brokerage numeric not null default 0,

    other_charges numeric not null default 0,

    entry_reason text,

    exit_reason text,

    psychology_notes text,

    created_at timestamptz not null default now(),

    updated_at timestamptz not null default now()

);


-- =====================================================
-- 2. CAPITAL TRANSACTIONS TABLE
-- =====================================================

create table if not exists public.capital_transactions (

    id uuid primary key default gen_random_uuid(),

    user_id uuid not null
        references auth.users(id)
        on delete cascade,

    transaction_type text not null
        check (
            transaction_type in ('deposit', 'withdrawal')
        ),

    amount numeric not null
        check (amount > 0),

    transaction_date date not null default current_date,

    description text,

    created_at timestamptz not null default now()

);


-- =====================================================
-- 3. DATABASE INDEXES
-- =====================================================

create index if not exists trades_user_entry_time_idx
on public.trades(user_id, entry_time desc);

create index if not exists trades_user_record_type_idx
on public.trades(user_id, record_type);

create index if not exists capital_user_date_idx
on public.capital_transactions(user_id, transaction_date desc);


-- =====================================================
-- 4. ENABLE ROW LEVEL SECURITY
-- =====================================================

alter table public.trades
enable row level security;

alter table public.capital_transactions
enable row level security;


-- =====================================================
-- 5. TRADES SECURITY POLICIES
-- =====================================================

drop policy if exists "Users can view own trades"
on public.trades;

create policy "Users can view own trades"
on public.trades
for select
to authenticated
using (
    auth.uid() = user_id
);


drop policy if exists "Users can insert own trades"
on public.trades;

create policy "Users can insert own trades"
on public.trades
for insert
to authenticated
with check (
    auth.uid() = user_id
);


drop policy if exists "Users can update own trades"
on public.trades;

create policy "Users can update own trades"
on public.trades
for update
to authenticated
using (
    auth.uid() = user_id
)
with check (
    auth.uid() = user_id
);


drop policy if exists "Users can delete own trades"
on public.trades;

create policy "Users can delete own trades"
on public.trades
for delete
to authenticated
using (
    auth.uid() = user_id
);


-- =====================================================
-- 6. CAPITAL SECURITY POLICIES
-- =====================================================

drop policy if exists "Users can view own capital"
on public.capital_transactions;

create policy "Users can view own capital"
on public.capital_transactions
for select
to authenticated
using (
    auth.uid() = user_id
);


drop policy if exists "Users can insert own capital"
on public.capital_transactions;

create policy "Users can insert own capital"
on public.capital_transactions
for insert
to authenticated
with check (
    auth.uid() = user_id
);


drop policy if exists "Users can update own capital"
on public.capital_transactions;

create policy "Users can update own capital"
on public.capital_transactions
for update
to authenticated
using (
    auth.uid() = user_id
)
with check (
    auth.uid() = user_id
);


drop policy if exists "Users can delete own capital"
on public.capital_transactions;

create policy "Users can delete own capital"
on public.capital_transactions
for delete
to authenticated
using (
    auth.uid() = user_id
);


-- =====================================================
-- 7. AUTOMATIC UPDATED_AT FUNCTION
-- =====================================================

create or replace function public.set_updated_at()

returns trigger

language plpgsql

as $$

begin

    new.updated_at = now();

    return new;

end;

$$;


-- =====================================================
-- 8. TRADES UPDATE TRIGGER
-- =====================================================

drop trigger if exists set_trades_updated_at
on public.trades;

create trigger set_trades_updated_at

before update on public.trades

for each row

execute function public.set_updated_at();


-- =====================================================
-- DATABASE SETUP COMPLETE
-- =====================================================