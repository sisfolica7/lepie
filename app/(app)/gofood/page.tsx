import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getSettings } from "@/lib/data";
import { formatDate, jakartaDate } from "@/lib/dates";
import { formatRp } from "@/lib/money";
import { deleteGofood, saveGofood } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function GofoodPage({ searchParams }: { searchParams: FlashParams }) {
  const user = await requireUser();
  const { ok, error } = await searchParams;
  const [settings, rows] = await Promise.all([
    getSettings(),
    sql<{ d: string; orders_count: number; gross: number; commission: number; payout: number; note: string | null; by: string | null }[]>`
      select g.business_date::text as d, g.orders_count, g.gross, g.commission, g.payout, g.note, u.name as by
      from gofood_daily g left join users u on u.id = g.updated_by order by g.business_date desc limit 60`,
  ]);
  return (
    <>
      <h1>GoFood daily totals</h1>
      <Flash ok={ok} error={error} />
      <div className="panel">
        <form action={saveGofood} className="row">
          <label>Date<input type="date" name="date" defaultValue={jakartaDate()} required /></label>
          <label>Orders<input name="orders" inputMode="numeric" style={{ width: 80 }} placeholder="0" /></label>
          <label>Total sales (Rp)<input name="gross" inputMode="numeric" required placeholder="150000" /></label>
          <label>Commission (Rp)<input name="commission" inputMode="numeric" placeholder={`blank = ${settings.gofood_commission_bps / 100}%`} /></label>
          <label>Payout (Rp)<input name="payout" inputMode="numeric" placeholder="blank = sales − commission" /></label>
          <label style={{ flex: 1, minWidth: 160 }}>Note<input name="note" /></label>
          <button className="primary" type="submit">Save</button>
        </form>
        <p className="small muted" style={{ marginBottom: 0 }}>
          Copy the day&apos;s totals from the GoBiz app. Saving the same date again replaces it. Once a day has a total here, its
          GoFood money in the reports comes from this total instead of orders tapped on the cashier screen.
        </p>
      </div>
      <h2>Saved days</h2>
      <div className="panel table-wrap">
        <table>
          <thead><tr><th>Date</th><th className="num">Orders</th><th className="num">Sales</th><th className="num">Commission</th><th className="num">Payout</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.d}>
                <td>{formatDate(r.d)}</td>
                <td className="num">{r.orders_count}</td>
                <td className="num">{formatRp(r.gross)}</td>
                <td className="num">{formatRp(-r.commission)}</td>
                <td className="num">{formatRp(r.payout)}</td>
                <td className="small">{r.note}<span className="muted"> {r.by ? `· ${r.by}` : ""}</span></td>
                <td>
                  {user.role === "owner" && (
                    <form action={deleteGofood}><input type="hidden" name="date" value={r.d} /><button className="danger small">Delete</button></form>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">No GoFood totals yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
