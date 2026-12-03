ALTER TABLE public.project_expenses ALTER COLUMN expense_kind SET DEFAULT 'studio';
ALTER TABLE public.expense_transactions ADD COLUMN IF NOT EXISTS expense_kind text NOT NULL DEFAULT 'studio';
ALTER TABLE public.expense_transactions ADD COLUMN IF NOT EXISTS source_expense_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS expense_transactions_source_expense_unique ON public.expense_transactions(source_expense_id);
WITH pe AS (
 SELECT id, project_id, expense_date, amount, category, expense_kind, row_number() OVER (PARTITION BY project_id, expense_date, amount, category ORDER BY created_at, id) n FROM public.project_expenses
), et AS (
 SELECT id, project_id, transaction_date, amount, notes, row_number() OVER (PARTITION BY project_id, transaction_date, amount, notes ORDER BY created_at, id) n FROM public.expense_transactions WHERE source_expense_id IS NULL
)
UPDATE public.expense_transactions t SET source_expense_id=pe.id, expense_kind=coalesce(pe.expense_kind,'studio') FROM pe JOIN et ON pe.project_id IS NOT DISTINCT FROM et.project_id AND pe.expense_date=et.transaction_date AND pe.amount=et.amount AND pe.category=et.notes AND pe.n=et.n WHERE t.id=et.id;
CREATE OR REPLACE FUNCTION public.validate_expense_classification() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.expense_kind IS NULL OR NEW.expense_kind NOT IN ('studio','personal') THEN RAISE EXCEPTION 'Choose Studio / Business or Personal / Home'; END IF;
 IF NEW.expense_kind='personal' THEN
   IF NEW.category NOT IN ('Groceries & Vegetables','Food & Dining / Snacks','Home Utilities & Maintenance','Family / Personal Shopping','Medical & Healthcare','Others / Miscellaneous','Fuel / Petrol','Owner Salary / Personal Draw') THEN RAISE EXCEPTION 'Choose a Personal / Home sub-category'; END IF;
   NEW.project_id := NULL;
 ELSIF NEW.category IN ('Groceries & Vegetables','Food & Dining / Snacks','Home Utilities & Maintenance','Family / Personal Shopping','Medical & Healthcare','Others / Miscellaneous') THEN
   RAISE EXCEPTION 'Personal / Home categories cannot be Studio expenses';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_expense_classification BEFORE INSERT OR UPDATE ON public.project_expenses FOR EACH ROW EXECUTE FUNCTION public.validate_expense_classification();
CREATE OR REPLACE FUNCTION public.tg_expense_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN DELETE FROM public.expense_transactions WHERE source_expense_id=OLD.id; RETURN OLD; END IF;
 INSERT INTO public.expense_transactions(source_expense_id, expense_kind, project_id, transaction_date, amount, is_cash, notes, account_id)
 VALUES(NEW.id, NEW.expense_kind, NEW.project_id, NEW.expense_date, NEW.amount, true, NEW.category, (SELECT id FROM public.chart_of_accounts WHERE account_name=NEW.category LIMIT 1))
 ON CONFLICT(source_expense_id) DO UPDATE SET expense_kind=EXCLUDED.expense_kind, project_id=EXCLUDED.project_id, transaction_date=EXCLUDED.transaction_date, amount=EXCLUDED.amount, is_cash=EXCLUDED.is_cash, notes=EXCLUDED.notes, account_id=EXCLUDED.account_id;
 RETURN NEW;
END $$;
CREATE TRIGGER expense_sync_changes AFTER UPDATE OR DELETE ON public.project_expenses FOR EACH ROW EXECUTE FUNCTION public.tg_expense_sync();
CREATE OR REPLACE FUNCTION public.get_profit_and_loss(start_date date,end_date date) RETURNS TABLE(total_income numeric,total_direct_costs numeric,total_operating_expenses numeric,net_profit numeric) LANGUAGE sql STABLE SET search_path=public AS $$
 WITH income AS (SELECT coalesce(sum(amount),0) v FROM public.income_transactions WHERE transaction_date BETWEEN start_date AND end_date),
 direct AS (SELECT coalesce(sum(amount),0) v FROM public.expense_transactions WHERE project_id IS NOT NULL AND expense_kind='studio' AND notes IS DISTINCT FROM 'Owner Salary / Personal Draw' AND transaction_date BETWEEN start_date AND end_date),
 opex AS (SELECT coalesce(sum(amount),0) v FROM public.expense_transactions WHERE project_id IS NULL AND expense_kind='studio' AND notes IS DISTINCT FROM 'Owner Salary / Personal Draw' AND transaction_date BETWEEN start_date AND end_date)
 SELECT income.v,direct.v,opex.v,income.v-direct.v-opex.v FROM income,direct,opex;
$$;
CREATE OR REPLACE FUNCTION public.get_project_profit_report() RETURNS TABLE(project_id uuid,project_name text,total_amount numeric,total_received numeric,total_expenses numeric,project_profit numeric,balance_due numeric) LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT p.id,p.project_name,p.total_amount,
 coalesce((SELECT sum(pp.amount) FROM public.project_payments pp WHERE pp.project_id=p.id),0),
 coalesce((SELECT sum(pe.amount) FROM public.project_expenses pe WHERE pe.project_id=p.id AND pe.expense_kind='studio' AND pe.category<>'Owner Salary / Personal Draw'),0),
 p.total_amount-coalesce((SELECT sum(pe.amount) FROM public.project_expenses pe WHERE pe.project_id=p.id AND pe.expense_kind='studio' AND pe.category<>'Owner Salary / Personal Draw'),0),p.balance_due FROM public.projects p ORDER BY p.project_name;
$$;