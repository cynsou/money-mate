CREATE TABLE public.budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL DEFAULT auth.uid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 100),
 monthly_income numeric(12,2) NOT NULL DEFAULT 0 CHECK(monthly_income>=0),
 needs numeric(12,2) NOT NULL DEFAULT 0 CHECK(needs>=0), wants numeric(12,2) NOT NULL DEFAULT 0 CHECK(wants>=0), savings numeric(12,2) NOT NULL DEFAULT 0 CHECK(savings>=0),
 is_primary boolean NOT NULL DEFAULT false, is_test boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(needs+wants+savings<=monthly_income)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.budgets TO authenticated;
GRANT ALL ON public.budgets TO service_role;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
CREATE INDEX budgets_owner_created_idx ON public.budgets(user_id,created_at,id);
CREATE UNIQUE INDEX budgets_one_primary_idx ON public.budgets(user_id) WHERE is_primary;
CREATE POLICY "Owners read budgets" ON public.budgets FOR SELECT TO authenticated USING ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners add budgets" ON public.budgets FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners edit budgets" ON public.budgets FOR UPDATE TO authenticated USING ((SELECT auth.uid())=user_id) WITH CHECK ((SELECT auth.uid())=user_id);
CREATE POLICY "Owners delete budgets" ON public.budgets FOR DELETE TO authenticated USING ((SELECT auth.uid())=user_id);
INSERT INTO public.budgets(user_id,name,monthly_income,needs,wants,savings,is_primary,is_test)
SELECT user_id,'Starter budget',sum(amount),round(sum(amount)*0.5,2),round(sum(amount)*0.3,2),sum(amount)-round(sum(amount)*0.5,2)-round(sum(amount)*0.3,2),true,bool_and(is_test)
FROM public.financial_entries WHERE kind='income' GROUP BY user_id;
CREATE FUNCTION public.lock_budget_owner() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(COALESCE(NEW.user_id,OLD.user_id)::text,0));
 IF TG_OP='UPDATE' THEN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Budget owner cannot change.'; END IF;
  IF OLD.is_test AND ROW(NEW.name,NEW.monthly_income,NEW.needs,NEW.wants,NEW.savings) IS DISTINCT FROM ROW(OLD.name,OLD.monthly_income,OLD.needs,OLD.wants,OLD.savings) THEN NEW.is_test=false; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lock_budget_changes BEFORE INSERT OR UPDATE OR DELETE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.lock_budget_owner();
CREATE FUNCTION public.check_budget_primary() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE owner_id uuid := COALESCE(NEW.user_id,OLD.user_id);
BEGIN
 IF EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id) AND (SELECT count(*) FROM public.budgets WHERE user_id=owner_id AND is_primary)<>1 THEN RAISE EXCEPTION 'One budget must be primary.'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER enforce_budget_primary AFTER INSERT OR UPDATE OR DELETE ON public.budgets DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.check_budget_primary();
CREATE FUNCTION public.manage_budget(action text, budget_id uuid DEFAULT NULL, budget_name text DEFAULT NULL, income numeric DEFAULT 0, needs_amount numeric DEFAULT 0, wants_amount numeric DEFAULT 0, savings_amount numeric DEFAULT 0, make_primary boolean DEFAULT false) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE owner_id uuid := auth.uid(); result_id uuid; choose_primary boolean;
BEGIN
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Sign in to manage budgets.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(owner_id::text,0));
 IF action NOT IN ('save','primary','delete') OR action IS NULL THEN RAISE EXCEPTION 'Invalid budget action.'; END IF;
 IF budget_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND id=budget_id) THEN RAISE EXCEPTION 'Budget not found.'; END IF;
 IF action='save' THEN
  choose_primary := COALESCE(make_primary,false) OR NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND is_primary) OR EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND id=budget_id AND is_primary);
  IF choose_primary THEN UPDATE public.budgets SET is_primary=false WHERE user_id=owner_id AND is_primary; END IF;
  IF budget_id IS NULL THEN
   INSERT INTO public.budgets(user_id,name,monthly_income,needs,wants,savings,is_primary) VALUES(owner_id,trim(budget_name),income,needs_amount,wants_amount,savings_amount,choose_primary) RETURNING id INTO result_id;
  ELSE
   UPDATE public.budgets SET name=trim(budget_name),monthly_income=income,needs=needs_amount,wants=wants_amount,savings=savings_amount,is_primary=choose_primary WHERE user_id=owner_id AND id=budget_id RETURNING id INTO result_id;
  END IF;
 ELSIF action='primary' THEN
  IF budget_id IS NULL THEN RAISE EXCEPTION 'Choose a budget.'; END IF;
  UPDATE public.budgets SET is_primary=false WHERE user_id=owner_id AND is_primary;
  UPDATE public.budgets SET is_primary=true WHERE user_id=owner_id AND id=budget_id;
  result_id:=budget_id;
 ELSE
  IF budget_id IS NULL THEN RAISE EXCEPTION 'Choose a budget.'; END IF;
  DELETE FROM public.budgets WHERE user_id=owner_id AND id=budget_id;
  IF NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND is_primary) THEN
   UPDATE public.budgets SET is_primary=true WHERE user_id=owner_id AND id=(SELECT id FROM public.budgets WHERE user_id=owner_id ORDER BY created_at,id LIMIT 1);
  END IF;
 END IF;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.manage_budget(text,uuid,text,numeric,numeric,numeric,numeric,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_budget(text,uuid,text,numeric,numeric,numeric,numeric,boolean) TO authenticated;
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
   INSERT INTO public.bank_accounts(user_id,bank_name,nickname,account_type,last4,balance,is_test) VALUES(owner_id,'Test Bank','Test Checking','checking','1234',557.40,true),(owner_id,'Test Bank','Test Savings','savings','5678',245.00,true);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.savings_goals WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.savings_goals(user_id,name,saved,target,is_test) VALUES(owner_id,'Rainy Day Fund',185,300,true),(owner_id,'Spring Break',60,250,true);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.financial_entries WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.financial_entries(user_id,kind,name,amount,day_offset,bucket,is_test) SELECT owner_id,v.kind,v.name,v.amount,v.day_offset,v.bucket,true FROM (VALUES
   ('income','Monthly income',1400.00,0,'Food'),('bill','Rent',480.00,1,'Rent'),('bill','Phone bill',45.00,9,'Subscriptions'),('bill','Spotify',5.99,20,'Subscriptions'),
   ('transaction','Campus Coffee',5.75,0,'Food'),('transaction','Chipotle',12.40,1,'Food'),('transaction','Uber',14.20,1,'Transport'),('transaction','Netflix',15.49,2,'Subscriptions'),('transaction','AMC Theaters',18.00,3,'Fun'),('transaction','Trader Joe''s',42.18,4,'Food'),('transaction','Campus Bookstore',34.99,5,'School'),('transaction','Campus Coffee',5.75,6,'Food'),('transaction','DoorDash',23.60,6,'Food'),('transaction','Steam',19.99,9,'Fun')
   ) AS v(kind,name,amount,day_offset,bucket);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND is_test) THEN
   INSERT INTO public.budgets(user_id,name,monthly_income,needs,wants,savings,is_primary,is_test) VALUES(owner_id,'Starter budget',1400,700,420,280,NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id),true);
  END IF;
 ELSE
  DELETE FROM public.bank_accounts WHERE user_id=owner_id AND (action='initialize' OR is_test);
  DELETE FROM public.savings_goals WHERE user_id=owner_id AND (action='initialize' OR is_test);
  DELETE FROM public.financial_entries WHERE user_id=owner_id AND (action='initialize' OR is_test);
  DELETE FROM public.budgets WHERE user_id=owner_id AND (action='initialize' OR is_test);
  IF NOT EXISTS(SELECT 1 FROM public.budgets WHERE user_id=owner_id AND is_primary) THEN
   UPDATE public.budgets SET is_primary=true WHERE user_id=owner_id AND id=(SELECT id FROM public.budgets WHERE user_id=owner_id ORDER BY created_at,id LIMIT 1);
  END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.manage_account_data(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_account_data(text,boolean) TO authenticated;