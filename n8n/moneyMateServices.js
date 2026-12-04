// moneyMateServices.js — call the Member 6 services (Alerts + Savings goals)
// Copy into the app, e.g. src/lib/moneyMateServices.js
// Works in the browser and in Next.js server code (Node 18+ has fetch).

const ALERTS_URL =
  (typeof process !== 'undefined' && process.env && process.env.N8N_ALERTS_URL) ||
  'https://bcreative.app.n8n.cloud/webhook/alerts';
const GOALS_URL =
  (typeof process !== 'undefined' && process.env && process.env.N8N_GOALS_URL) ||
  'https://bcreative.app.n8n.cloud/webhook/goals';

// Today's date in the USER'S time zone, as YYYY-MM-DD (don't use UTC dates).
export function todayLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function post(url, payload, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (!res.ok) return { ok: false, error: `Service returned ${res.status}`, data: null };
    const data = await res.json();
    if (data.warnings && data.warnings.length) console.warn('[MoneyMate service warnings]', data.warnings);
    return { ok: true, error: null, data };
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? 'Service timed out' : 'Could not reach the service';
    return { ok: false, error: msg, data: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Alerts: bill reminders, low-balance / overdraft warnings, 14-day projection.
 * @param {{ balance:number, bills:{name:string, amount:number, dueDate:string}[],
 *           income?:{name:string, amount:number, date:string}[], threshold?:number, today?:string }} input
 * @returns {Promise<{ok:boolean, error:string|null, data:{alerts:{type:string,date:string,message:string}[],
 *           projection:{date:string,balance:number}[], lowestBalance:number, lowestDate:string, warnings:string[]}|null}>}
 */
export function getAlerts(input) {
  return post(ALERTS_URL, { today: todayLocal(), threshold: 50, ...input });
}

/**
 * Savings goals: progress %, monthly amount needed, on-track status, card message.
 * @param {{ goals:{name:string, target:number, saved:number, targetDate?:string, monthlyContribution?:number}[], today?:string }} input
 * @returns {Promise<{ok:boolean, error:string|null, data:{goals:{name:string, percent:number, status:string,
 *           message:string, neededPerMonth?:number, projectedFinish?:string}[], warnings:string[]}|null}>}
 */
export function getGoals(input) {
  return post(GOALS_URL, { today: todayLocal(), ...input });
}

/* ---------- Example (React) ----------
import { useEffect, useState } from 'react';
import { getAlerts, getGoals } from '@/lib/moneyMateServices';

export function AlertsAndGoals({ balance, bills, income, goals }) {
  const [alerts, setAlerts] = useState([]);
  const [goalCards, setGoalCards] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    getAlerts({ balance, bills, income }).then(r => r.ok ? setAlerts(r.data.alerts) : setError(r.error));
    getGoals({ goals }).then(r => r.ok ? setGoalCards(r.data.goals) : setError(r.error));
  }, [balance, bills, income, goals]);

  if (error) return <p>Alerts are unavailable right now.</p>;
  return (
    <div>
      {alerts.map(a => <div key={a.type + a.date + a.message}>{a.message}</div>)}
      {goalCards.map(g => (
        <div key={g.name}>
          <strong>{g.name}</strong>
          <progress value={g.percent ?? 0} max="100" />
          <p>{g.message}</p>
        </div>
      ))}
    </div>
  );
}
--------------------------------------- */
