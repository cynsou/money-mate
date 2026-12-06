ALTER TABLE public.bank_accounts ADD COLUMN is_test boolean NOT NULL DEFAULT false;
ALTER TABLE public.savings_goals ADD COLUMN is_test boolean NOT NULL DEFAULT false;
UPDATE public.savings_goals SET is_test=true WHERE created_at='2026-12-05 13:15:35.35186+00'::timestamptz AND ((name='Rainy Day Fund' AND saved=185 AND target=300) OR (name='Spring Break' AND saved=60 AND target=250));
CREATE TABLE public.financial_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
 kind text NOT NULL CHECK(kind IN ('bill','transaction','income')), name text NOT NULL,
 amount numeric(12,2) NOT NULL CHECK(amount>=0), day_offset integer NOT NULL DEFAULT 0,
 bucket text NOT NULL DEFAULT 'Food' CHECK(bucket IN ('Rent','Food','Fun','Transport','Subscriptions','School')),
 is_test boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.financial_entries TO authenticated;
GRANT ALL ON public.financial_entries TO service_role;
ALTER TABLE public.financial_entries ENABLE ROW LEVEL SECURITY;
CREATE INDEX financial_entries_user_idx ON public.financial_entries(user_id);
CREATE POLICY "Owners read financial entries" ON public.financial_entries FOR SELECT TO authenticated USING ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners add financial entries" ON public.financial_entries FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners update financial entries" ON public.financial_entries FOR UPDATE TO authenticated USING ((SELECT auth.uid())=user_id) WITH CHECK ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners delete financial entries" ON public.financial_entries FOR DELETE TO authenticated USING ((SELECT auth.uid())=user_id);
INSERT INTO public.financial_entries(user_id,kind,name,amount,day_offset,bucket,is_test)
SELECT p.id,v.kind,v.name,v.amount,v.day_offset,v.bucket,true FROM public.profiles p CROSS JOIN (VALUES
 ('income','Monthly income',1400.00,0,'Food'),
 ('bill','Rent',480.00,1,'Rent'),('bill','Phone bill',45.00,9,'Subscriptions'),('bill','Spotify',5.99,20,'Subscriptions'),
 ('transaction','Campus Coffee',5.75,0,'Food'),('transaction','Chipotle',12.40,1,'Food'),('transaction','Uber',14.20,1,'Transport'),('transaction','Netflix',15.49,2,'Subscriptions'),('transaction','AMC Theaters',18.00,3,'Fun'),('transaction','Trader Joe''s',42.18,4,'Food'),('transaction','Campus Bookstore',34.99,5,'School'),('transaction','Campus Coffee',5.75,6,'Food'),('transaction','DoorDash',23.60,6,'Food'),('transaction','Steam',19.99,9,'Fun')
) AS v(kind,name,amount,day_offset,bucket);
CREATE OR REPLACE FUNCTION public.manage_account_data(action text, confirmed boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE owner_id uuid := auth.uid();
BEGIN
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to manage your account data.'; END IF;
 IF action NOT IN ('add_test','remove_test','initialize') OR action IS NULL THEN RAISE EXCEPTION 'Invalid account action.'; END IF;
 IF action='initialize' AND confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirm before clearing account data.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
 IF action='add_test' THEN
  IF NOT EXISTS(SELECT 1 FROM public.bank_accounts WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.bank_accounts(user_id,bank_name,nickname,account_type,last4,balance,is_test) VALUES
   (owner_id,'Test Bank','Test Checking','checking','1234',557.40,true),(owner_id,'Test Bank','Test Savings','savings','5678',245.00,true);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.savings_goals WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.savings_goals(user_id,name,saved,target,is_test) VALUES (owner_id,'Rainy Day Fund',185,300,true),(owner_id,'Spring Break',60,250,true);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.financial_entries WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.financial_entries(user_id,kind,name,amount,day_offset,bucket,is_test) SELECT owner_id,v.kind,v.name,v.amount,v.day_offset,v.bucket,true FROM (VALUES
   ('income','Monthly income',1400.00,0,'Food'),('bill','Rent',480.00,1,'Rent'),('bill','Phone bill',45.00,9,'Subscriptions'),('bill','Spotify',5.99,20,'Subscriptions'),
   ('transaction','Campus Coffee',5.75,0,'Food'),('transaction','Chipotle',12.40,1,'Food'),('transaction','Uber',14.20,1,'Transport'),('transaction','Netflix',15.49,2,'Subscriptions'),('transaction','AMC Theaters',18.00,3,'Fun'),('transaction','Trader Joe''s',42.18,4,'Food'),('transaction','Campus Bookstore',34.99,5,'School'),('transaction','Campus Coffee',5.75,6,'Food'),('transaction','DoorDash',23.60,6,'Food'),('transaction','Steam',19.99,9,'Fun')
   ) AS v(kind,name,amount,day_offset,bucket);
  END IF;
 ELSE
  DELETE FROM public.bank_accounts WHERE user_id=owner_id AND (action='initialize' OR is_test);
  DELETE FROM public.savings_goals WHERE user_id=owner_id AND (action='initialize' OR is_test);
  DELETE FROM public.financial_entries WHERE user_id=owner_id AND (action='initialize' OR is_test);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.manage_account_data(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_account_data(text,boolean) TO authenticated;
CREATE OR REPLACE FUNCTION public.preserve_edited_test_data() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.is_test AND (to_jsonb(NEW)-'is_test'-'created_at') IS DISTINCT FROM (to_jsonb(OLD)-'is_test'-'created_at') THEN NEW.is_test=false; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER preserve_edited_test_accounts BEFORE UPDATE ON public.bank_accounts FOR EACH ROW EXECUTE FUNCTION public.preserve_edited_test_data();
CREATE TRIGGER preserve_edited_test_goals BEFORE UPDATE ON public.savings_goals FOR EACH ROW EXECUTE FUNCTION public.preserve_edited_test_data();
CREATE TRIGGER preserve_edited_test_entries BEFORE UPDATE ON public.financial_entries FOR EACH ROW EXECUTE FUNCTION public.preserve_edited_test_data();