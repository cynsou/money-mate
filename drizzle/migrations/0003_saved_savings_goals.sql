CREATE TABLE public.savings_goals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
 saved numeric(12,2) NOT NULL DEFAULT 0 CHECK (saved >= 0),
 target numeric(12,2) NOT NULL CHECK (target > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.savings_goals TO authenticated;
GRANT ALL ON public.savings_goals TO service_role;
ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read savings goals" ON public.savings_goals FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY "Owners add savings goals" ON public.savings_goals FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Owners edit savings goals" ON public.savings_goals FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Owners delete savings goals" ON public.savings_goals FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE INDEX savings_goals_user_id_idx ON public.savings_goals(user_id);
INSERT INTO public.savings_goals(user_id, name, saved, target) SELECT id, 'Rainy Day Fund', 185.00, 300.00 FROM public.profiles;
INSERT INTO public.savings_goals(user_id, name, saved, target) SELECT id, 'Spring Break', 60.00, 250.00 FROM public.profiles;