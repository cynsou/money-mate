ALTER TABLE public.profiles
  ADD COLUMN phone_number text,
  ADD COLUMN currency text NOT NULL DEFAULT 'USD',
  ADD COLUMN timezone text NOT NULL DEFAULT 'America/New_York',
  ADD COLUMN safety_buffer numeric(12,2) NOT NULL DEFAULT 50;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_phone_number_length CHECK (phone_number IS NULL OR char_length(phone_number) <= 30),
  ADD CONSTRAINT profiles_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT profiles_safety_buffer_range CHECK (safety_buffer >= 0 AND safety_buffer <= 1000000);

ALTER TABLE public.bank_accounts
  DROP CONSTRAINT IF EXISTS bank_accounts_account_type_check;

ALTER TABLE public.bank_accounts
  ADD CONSTRAINT bank_accounts_account_type_check CHECK (account_type IN ('checking', 'savings', 'credit'));