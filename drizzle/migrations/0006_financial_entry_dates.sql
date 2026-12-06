ALTER TABLE public.financial_entries ADD COLUMN entry_date date;
ALTER TABLE public.financial_entries DISABLE TRIGGER preserve_edited_test_entries;
UPDATE public.financial_entries f SET entry_date=(f.created_at AT TIME ZONE COALESCE((SELECT timezone FROM public.profiles WHERE id=f.user_id),'America/New_York'))::date + CASE WHEN f.kind='transaction' THEN -f.day_offset WHEN f.kind='bill' THEN f.day_offset ELSE 0 END WHERE f.entry_date IS NULL;
ALTER TABLE public.financial_entries ENABLE TRIGGER preserve_edited_test_entries;
CREATE FUNCTION public.set_financial_entry_date() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.entry_date IS NULL THEN
  NEW.entry_date := (NEW.created_at AT TIME ZONE COALESCE((SELECT timezone FROM public.profiles WHERE id=NEW.user_id),'America/New_York'))::date + CASE WHEN NEW.kind='transaction' THEN -NEW.day_offset WHEN NEW.kind='bill' THEN NEW.day_offset ELSE 0 END;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER set_financial_entry_date BEFORE INSERT ON public.financial_entries FOR EACH ROW EXECUTE FUNCTION public.set_financial_entry_date();
CREATE INDEX financial_entries_history_idx ON public.financial_entries(user_id,kind,entry_date DESC,id);
COMMENT ON COLUMN public.financial_entries.day_offset IS 'DEPRECATED for reads: entry_date is the fixed transaction or due date. Retained for legacy sample insertion.';