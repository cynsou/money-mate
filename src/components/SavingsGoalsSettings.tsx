import { useState } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { savingsGoalsQuery } from "@/lib/accounts";
import { amountInput, money } from "@/lib/money";
import { Button } from "@/components/ui/button";

const field = "mt-1 w-full rounded-xl border border-input bg-background px-4 py-2.5 outline-hidden focus:ring-2 focus:ring-ring";

export function SavingsGoalsSettings({ currency }: { currency: string }) {
  const { data: goals } = useSuspenseQuery(savingsGoalsQuery);
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState("0.00");
  const [target, setTarget] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  function reset() {
    setEditingId(null);
    setName("");
    setSaved("0.00");
    setTarget("");
  }
  const save = useMutation({
    mutationFn: async () => {
      const goal = { name: name.trim(), saved: Number(saved), target: Number(target) };
      if (!goal.name || goal.name.length > 100) throw new Error("Enter a goal name of 100 characters or fewer.");
      if (!saved.trim() || !target.trim() || !Number.isFinite(goal.saved) || !Number.isFinite(goal.target) || goal.saved < 0 || goal.target <= 0) {
        throw new Error("Enter an amount saved of zero or more and a target greater than zero.");
      }
      const result = editingId
        ? await supabase.from("savings_goals").update(goal).eq("id", editingId).select("id").single()
        : await supabase.from("savings_goals").insert(goal).select("id").single();
      if (result.error) throw new Error("Couldn't save this goal. Please try again.");
    },
    onSuccess: async () => {
      reset();
      setMessage("Goal saved.");
      await qc.invalidateQueries({ queryKey: savingsGoalsQuery.queryKey });
    },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("savings_goals").delete().eq("id", id).select("id").single();
      if (error) throw new Error("Couldn't delete this goal. Please try again.");
    },
    onSuccess: async (_, id) => {
      if (editingId === id) reset();
      setDeletingId(null);
      setMessage("Goal deleted.");
      await qc.invalidateQueries({ queryKey: savingsGoalsQuery.queryKey });
    },
  });
  const pending = save.isPending || remove.isPending;
  const normalize = (value: string) => value.trim() && Number.isFinite(Number(value)) ? amountInput(Number(value)) : value;

  return (
    <>
      {goals.length === 0 ? <p className="mb-5 text-muted-foreground">No savings goals yet.</p> : (
        <ul className="mb-5 divide-y divide-border">
          {goals.map((goal) => (
            <li key={goal.id} className="py-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{goal.name}{goal.is_test && <span className="ml-2 text-xs text-muted-foreground">Test data</span>}</p>
                  <p className="text-sm text-muted-foreground">{money(goal.saved, currency)} of {money(goal.target, currency)}</p>
                </div>
                <Button variant="ghost" size="icon" title={`Edit ${goal.name}`} aria-label={`Edit ${goal.name}`} disabled={pending} onClick={() => {
                  setEditingId(goal.id); setName(goal.name); setSaved(amountInput(goal.saved)); setTarget(amountInput(goal.target));
                  setMessage(""); save.reset(); remove.reset(); setDeletingId(null);
                }}><Pencil /></Button>
                <Button variant="ghost" size="icon" title={`Delete ${goal.name}`} aria-label={`Delete ${goal.name}`} disabled={pending} onClick={() => {
                  setDeletingId(goal.id); remove.reset(); setMessage("");
                }}><Trash2 /></Button>
              </div>
              {deletingId === goal.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <p className="w-full text-sm">Delete “{goal.name}”?</p>
                  <Button variant="destructive" size="sm" disabled={pending} onClick={() => remove.mutate(goal.id)}>Delete goal</Button>
                  <Button variant="outline" size="sm" disabled={pending} onClick={() => setDeletingId(null)}>Cancel</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3 className="mb-3 font-semibold">{editingId ? "Edit goal" : "New goal"}</h3>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault(); setMessage(""); save.mutate();
      }}>
        <label className="text-sm font-medium sm:col-span-2">Goal name
          <input className={field} aria-label="Goal name" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="text-sm font-medium">Amount saved ({currency})
          <input className={field} aria-label="Amount saved" required type="number" min="0" step="any" value={saved} onChange={(event) => setSaved(event.target.value)} onBlur={() => setSaved(normalize(saved))} />
        </label>
        <label className="text-sm font-medium">Target amount ({currency})
          <input className={field} aria-label="Target amount" required type="number" min="0.01" step="any" value={target} onChange={(event) => setTarget(event.target.value)} onBlur={() => setTarget(normalize(target))} />
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" disabled={pending}>{!editingId && <Plus />}{save.isPending ? "Saving…" : editingId ? "Save goal" : "Add goal"}</Button>
          {editingId && <Button type="button" variant="outline" disabled={pending} onClick={() => { reset(); save.reset(); }}>Cancel editing</Button>}
        </div>
      </form>
      {(save.error || remove.error) && <p role="alert" className="mt-3 text-sm text-destructive">{(save.error || remove.error)?.message}</p>}
      {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
    </>
  );
}