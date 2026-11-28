import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatRp } from "@/lib/money";
import { importGrab } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function GrabPage({ searchParams }: { searchParams: FlashParams }) {
  await requireUser("owner");
  const { ok, error } = await searchParams;
  const [days, payouts, imports] = await Promise.all([
    sql<{ d: string; orders: number; net_sales: number; commission: number; other_fees: number; payout: number; cancelled: number }[]>`
      select business_date::text as d,
        count(*) filter (where status !~* 'batal|cancel|gagal|fail')::int as orders,
        count(*) filter (where status ~* 'batal|cancel|gagal|fail')::int as cancelled,
        coalesce(sum(net_sales) filter (where status !~* 'batal|cancel|gagal|fail'), 0)::bigint as net_sales,
        coalesce(sum(commission) filter (where status !~* 'batal|cancel|gagal|fail'), 0)::bigint as commission,
        coalesce(sum(other_fees) filter (where status !~* 'batal|cancel|gagal|fail'), 0)::bigint as other_fees,
        coalesce(sum(payout) filter (where status !~* 'batal|cancel|gagal|fail'), 0)::bigint as payout
      from grab_transactions group by 1 order by 1 desc limit 60`,
    sql<{ payout_id: string; transfer_at: string | null; orders: number; payout: number }[]>`
      select payout_id, max(transfer_at) as transfer_at, count(*)::int as orders, sum(payout)::bigint as payout
      from grab_transactions where payout_id is not null group by 1 order by max(created_at) desc limit 30`,
    sql<{ id: number; filename: string; imported_at: Date; rows_total: number; rows_new: number; by: string | null }[]>`
      select i.id, i.filename, i.imported_at, i.rows_total, i.rows_new, u.name as by
      from grab_imports i left join users u on u.id = i.imported_by order by i.id desc limit 10`,
  ]);

  return (
    <>
      <h1>GrabFood</h1>
      <Flash ok={ok} error={error} />
      <div className="panel">
        <form action={importGrab} className="row">
          <label style={{ flex: 1 }}>
            GrabMerchant report (.xlsx)
            <input type="file" name="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
          </label>
          <button className="primary" type="submit">Import</button>
        </form>
        <p className="small muted" style={{ marginBottom: 0 }}>
          In the Grab Merchant portal, open Reports, pick the dates and download the Excel file. Importing the same days again is
          safe: orders already here are updated, not doubled. Once a day is imported, its GrabFood money in the reports comes
          from this file instead of the cashier screen.
        </p>
      </div>

      <h2>By day</h2>
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th className="num">Orders</th><th className="num">Sales</th><th className="num">Commission</th><th className="num">Other fees</th><th className="num">Payout</th></tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.d}>
                <td>{formatDate(d.d)}{d.cancelled > 0 && <span className="small muted"> · {d.cancelled} cancelled</span>}</td>
                <td className="num">{d.orders}</td>
                <td className="num">{formatRp(d.net_sales)}</td>
                <td className="num">{formatRp(-d.commission)}</td>
                <td className="num">{formatRp(-d.other_fees)}</td>
                <td className="num">{formatRp(d.payout)}</td>
              </tr>
            ))}
            {days.length === 0 && <tr><td colSpan={6} className="muted">Nothing imported yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="grid2">
        <div>
          <h2>Payouts to the bank</h2>
          <div className="panel table-wrap">
            <table>
              <thead><tr><th>Payout id</th><th>Transferred</th><th className="num">Orders</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.payout_id}><td className="small">{p.payout_id}</td><td className="small">{p.transfer_at}</td><td className="num">{p.orders}</td><td className="num">{formatRp(p.payout)}</td></tr>
                ))}
                {payouts.length === 0 && <tr><td colSpan={4} className="muted">No payouts yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="small muted">Check each amount against your bank statement.</p>
        </div>
        <div>
          <h2>Recent imports</h2>
          <div className="panel table-wrap">
            <table>
              <thead><tr><th>File</th><th className="num">Rows</th><th className="num">New</th></tr></thead>
              <tbody>
                {imports.map((i) => (
                  <tr key={i.id}>
                    <td className="small">{i.filename}<br /><span className="muted">{i.imported_at.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} · {i.by}</span></td>
                    <td className="num">{i.rows_total}</td>
                    <td className="num">{i.rows_new}</td>
                  </tr>
                ))}
                {imports.length === 0 && <tr><td colSpan={3} className="muted">None yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
