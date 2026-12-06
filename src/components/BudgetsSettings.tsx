import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { budgetsQuery } from "@/lib/accounts";
import { amountInput, budgetRemaining, money, starterBudget, validateBudget } from "@/lib/money";

const field = "mt-1 w-full rounded-xl border border-input bg-background px-4 py-2.5 outline-hidden focus:ring-2 focus:ring-ring";
const amountFields = [
  ["monthly_income", "Monthly income"], ["needs", "Needs"], ["wants", "Wants"], ["savings", "Savings"],
] as const;
type AmountKey = typeof amountFields[number][0];
const emptyAmounts = { monthly_income: "0.00", needs: "0.00", wants: "0.00", savings: "0.00" };

export function BudgetsSettings({ currency }: { currency: string }) {
  const { data: budgets } = useSuspenseQuery(budgetsQuery);
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [amounts, setAmounts] = useState(emptyAmounts);
  const [makePrimary, setMakePrimary] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const editingPrimary = budgets.some((b) => b.id === editingId && b.is_primary);
  const numeric = {
    monthly_income: Number(amounts.monthly_income), needs: Number(amounts.needs),
    wants: Number(amounts.wants), savings: Number(amounts.savings),
  };
  const remaining = budgetRemaining(numeric);
  function reset() { setEditingId(null); setName(""); setAmounts(emptyAmounts); setMakePrimary(false); }
  const mutation = useMutation({
    mutationFn: async (command: { action: "save" | "primary" | "delete"; id?: string }) => {
      if (command.action === "save") {
        const draft = {
          name, monthly_income: Number(Number(amounts.monthly_income).toFixed(2)),
          needs: Number(Number(amounts.needs).toFixed(2)), wants: Number(Number(amounts.wants).toFixed(2)),
          savings: Number(Number(amounts.savings).toFixed(2)),
        };
        const error = validateBudget(draft);
        if (error || amountFields.some(([key]) => !amounts[key].trim())) throw new Error(error ?? "Enter all budget amounts.");
        const { error: saveError } = await supabase.rpc("manage_budget", {
          action: "save", ...(editingId ? { budget_id: editingId } : {}), budget_name: name.trim(),
          income: draft.monthly_income, needs_amount: draft.needs, wants_amount: draft.wants, savings_amount: draft.savings,
          make_primary: makePrimary || editingPrimary || budgets.length === 0,
        });
        if (saveError) throw new Error("Couldn't save this budget. Check the amounts and try again.");
      } else {
        const { error } = await supabase.rpc("manage_budget", { action: command.action, ...(command.id ? { budget_id: command.id } : {}) });
        if (error) throw new Error("Couldn't update this budget. Please try again.");
      }
      return command;
    },
    onSuccess: async (command) => {
      if (command.action === "save" || command.id === editingId) reset();
      setDeletingId(null);
      await qc.invalidateQueries({ queryKey: budgetsQuery.queryKey });
      setMessage(command.action === "save" ? "Budget saved." : command.action === "primary" ? "Primary budget updated." : "Budget deleted.");
    },
  });
  const pending = mutation.isPending;
  const run = (command: { action: "save" | "primary" | "delete"; id?: string }) => { setMessage(""); mutation.mutate(command); };
  const updateAmount = (key: AmountKey, value: string) => setAmounts((current) => ({ ...current, [key]: value }));

  return (
    <>
      {budgets.length === 0 ? <p className="mb-5 text-muted-foreground">No budgets yet.</p> : (
        <ul className="mb-5 divide-y divide-border">
          {budgets.map((budget) => (
            <li key={budget.id} className="py-4" aria-label={`Budget: ${budget.name}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="min-w-0 break-words font-semibold">{budget.name}</h3>
                {budget.is_primary && <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground"><Star className="size-3" />Primary</span>}
                {budget.is_test && <span className="text-xs text-muted-foreground">Test data</span>}
                <div className="ml-auto flex shrink-0 gap-1">
                  {!budget.is_primary && <Button variant="ghost" size="icon" title={`Make ${budget.name} primary`} aria-label={`Make ${budget.name} primary`} disabled={pending} onClick={() => run({ action: "primary", id: budget.id })}><Star /></Button>}
                  <Button variant="ghost" size="icon" title={`Edit ${budget.name}`} aria-label={`Edit ${budget.name}`} disabled={pending} onClick={() => {
                    setEditingId(budget.id); setName(budget.name); setMakePrimary(budget.is_primary);
                    setAmounts({ monthly_income: amountInput(budget.monthly_income), needs: amountInput(budget.needs), wants: amountInput(budget.wants), savings: amountInput(budget.savings) });
                    setDeletingId(null); setMessage(""); mutation.reset();
                  }}><Pencil /></Button>
                  <Button variant="ghost" size="icon" title={`Delete ${budget.name}`} aria-label={`Delete ${budget.name}`} disabled={pending} onClick={() => { setDeletingId(budget.id); setMessage(""); mutation.reset(); }}><Trash2 /></Button>
                </div>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">Monthly income: {money(budget.monthly_income, currency)}</p>
              <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
                {([['needs', 'Needs'], ['wants', 'Wants'], ['savings', 'Savings']] as const).map(([key, label]) => <div key={key} className="flex flex-wrap justify-between gap-1 sm:block"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium tabular-nums">{money(budget[key], currency)}</dd></div>)}
              </dl>
              {deletingId === budget.id && <div className="mt-3 space-y-2">
                <p className="text-sm">Delete “{budget.name}”?{budget.is_primary && budgets.length > 1 ? " Another budget will become primary." : budget.is_primary ? " Your home page will have no budget until you add one." : ""}</p>
                <div className="flex gap-2"><Button variant="destructive" size="sm" disabled={pending} onClick={() => run({ action: "delete", id: budget.id })}>Delete budget</Button><Button variant="outline" size="sm" disabled={pending} onClick={() => setDeletingId(null)}>Cancel</Button></div>
              </div>}
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-3 font-semibold">{editingId ? "Edit budget" : "New budget"}</h3>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); run({ action: "save" }); }}>
        <label className="text-sm font-medium sm:col-span-2">Budget name<input className={field} aria-label="Budget name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {amountFields.map(([key, label]) => <label key={key} className="text-sm font-medium">{label} ({currency})<input className={field} aria-label={label} required type="number" min="0" step="any" value={amounts[key]} onChange={(event) => updateAmount(key, event.target.value)} onBlur={() => { if (amounts[key].trim() && Number.isFinite(Number(amounts[key]))) updateAmount(key, amountInput(Number(amounts[key]))); }} /></label>)}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <span className={`text-sm ${remaining < 0 ? "text-destructive" : "text-muted-foreground"}`}>Unallocated: {money(Number.isFinite(remaining) ? remaining : 0, currency)}</span>
          <Button type="button" variant="outline" size="sm" disabled={pending || !Number.isFinite(numeric.monthly_income) || numeric.monthly_income < 0} onClick={() => {
            const split = starterBudget(numeric.monthly_income);
            setAmounts((current) => ({ ...current, needs: amountInput(split.needs), wants: amountInput(split.wants), savings: amountInput(split.savings) }));
          }}>Use 50/30/20</Button>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2"><Checkbox checked={makePrimary || editingPrimary || budgets.length === 0} disabled={pending || editingPrimary || budgets.length === 0} onCheckedChange={(checked) => setMakePrimary(checked === true)} />Primary budget</label>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={pending}>{!editingId && <Plus />}{pending ? "Saving…" : editingId ? "Save budget" : "Add budget"}</Button>{editingId && <Button type="button" variant="outline" disabled={pending} onClick={() => { reset(); mutation.reset(); }}>Cancel editing</Button>}</div>
      </form>
      {mutation.error && <p role="alert" className="mt-3 text-sm text-destructive">{mutation.error.message}</p>}
      {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
    </>
  );
}