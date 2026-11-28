import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate, isYmd, jakartaDate, monthRange } from "@/lib/dates";
import { EXPENSE_CATEGORIES, formatRp } from "@/lib/money";
import { addExpense, deleteExpense } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

const PAID_FROM: Record<string, string> = { cash_drawer: "Cash drawer", bank: "Bank / QRIS account", owner: "Owner's pocket" };

export default async function ExpensesPage({ searchParams }: { searchParams: FlashParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = jakartaDate();
  const month = isYmd(`${sp.month}-01`) ? `${sp.month}-01` : today;
  const { from, to } = user.role === "owner" ? monthRange(month) : { from: today, to: today };
  const rows = await sql<{ id: number; expense_date: string; category: string; description: string; amount: number; paid_from: string; created_by: number | null; by: string | null }[]>`
    select e.id, e.expense_date::text, e.category, e.description, e.amount, e.paid_from, e.created_by, u.name as by
    from expenses e left join users u on u.id = e.created_by
    where e.expense_date between ${from} and ${to} order by e.expense_date desc, e.id desc`;
  const total = rows.reduce((a, r) => a + r.amount, 0);

  return (
    <>
      <h1>Expenses</h1>
      <Flash ok={sp.ok} error={sp.error} />
      <div className="panel">
        <form action={addExpense} className="row">
          <label>Date<input type="date" name="date" defaultValue={today} max={user.role === "owner" ? undefined : today} min={user.role === "owner" ? undefined : today} required /></label>
          <label>Category
            <select name="category" required defaultValue="">
              <option value="" disabled>Pick one</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label style={{ flex: 1, minWidth: 180 }}>What for<input name="description" required placeholder="Susu kental 2 kaleng" /></label>
          <label>Amount (Rp)<input name="amount" inputMode="numeric" required placeholder="25000" /></label>
          <label>Paid from
            <select name="paid_from" defaultValue="cash_drawer">
              {Object.entries(PAID_FROM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <button className="primary" type="submit">Add</button>
        </form>
        <p className="small muted" style={{ marginBottom: 0 }}>Expenses paid from the cash drawer lower the expected cash at closing.</p>
      </div>

      <div className="row" style={{ justifyContent: "space-between", marginTop: 16 }}>
        <h2 style={{ margin: 0 }}>{user.role === "owner" ? `${formatDate(from)} – ${formatDate(to)}` : "Today"} · {formatRp(total)}</h2>
        {user.role === "owner" && (
          <form className="row">
            <input type="month" name="month" defaultValue={from.slice(0, 7)} />
            <button type="submit">Show</button>
          </form>
        )}
      </div>
      <div className="panel table-wrap" style={{ marginTop: 8 }}>
        <table>
          <thead><tr><th>Date</th><th>Category</th><th>What for</th><th>Paid from</th><th className="num">Amount</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{formatDate(r.expense_date)}</td>
                <td className="small">{r.category}</td>
                <td>{r.description}<span className="small muted"> {r.by ? `· ${r.by}` : ""}</span></td>
                <td className="small">{PAID_FROM[r.paid_from]}</td>
                <td className="num">{formatRp(r.amount)}</td>
                <td>
                  {(user.role === "owner" || (r.created_by === user.id && r.expense_date === today)) && (
                    <form action={deleteExpense}><input type="hidden" name="id" value={r.id} /><button className="danger small">Delete</button></form>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="muted">No expenses.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
