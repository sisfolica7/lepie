import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { cashPosition, paymentsSplit } from "@/lib/data";
import { formatDate, isYmd, jakartaDate } from "@/lib/dates";
import { PAYMENT_LABEL, formatRp, type Payment } from "@/lib/money";
import { saveClosing } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function ClosingPage({ searchParams }: { searchParams: FlashParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = jakartaDate();
  const date = user.role === "owner" && isYmd(sp.date) ? sp.date : today;
  const [pos, payments, history] = await Promise.all([
    cashPosition(date),
    paymentsSplit(date, date),
    user.role === "owner"
      ? sql<{ d: string; expected_cash: number; counted_cash: number; difference: number; by: string | null }[]>`
          select c.business_date::text as d, c.expected_cash, c.counted_cash, c.difference, u.name as by
          from cash_closings c left join users u on u.id = c.closed_by order by c.business_date desc limit 14`
      : Promise.resolve([]),
  ]);
  const c = pos.closing;
  const opening = c?.opening_cash ?? pos.suggestedOpening;
  const expected = opening + pos.cashSales - pos.cashExpenses;
  const locked = c && user.role !== "owner";

  return (
    <>
      <h1>Cash close · {formatDate(date)}</h1>
      <Flash ok={sp.ok} error={sp.error} />
      {user.role === "owner" && (
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="date" name="date" defaultValue={date} max={today} />
          <button type="submit">Show day</button>
        </form>
      )}
      <div className="stats">
        <div className="stat"><span>Opening cash</span><b>{formatRp(opening)}</b></div>
        <div className="stat"><span>+ Cash sales</span><b>{formatRp(pos.cashSales)}</b></div>
        <div className="stat"><span>− Paid from drawer</span><b>{formatRp(pos.cashExpenses)}</b></div>
        <div className="stat"><span>= Expected in drawer</span><b>{formatRp(c?.expected_cash ?? expected)}</b></div>
        {c && (
          <div className="stat">
            <span>Counted · difference</span>
            <b>{formatRp(c.counted_cash)}</b>
            <span className={c.difference === 0 ? "good" : "bad"}>{c.difference === 0 ? "matches" : `${c.difference > 0 ? "+" : ""}${formatRp(c.difference)}`}</span>
          </div>
        )}
      </div>
      {c && c.expected_cash !== expected && (
        <div className="notice">Sales or expenses changed after this day was closed. Close again to update the expected cash ({formatRp(expected)} now).</div>
      )}

      <div className="grid2">
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>{c ? "Closed" : "Close the drawer"}</h2>
          {c && <p className="small muted">Closed by {c.closed_by_name} at {c.closed_at.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}{c.note ? ` · ${c.note}` : ""}</p>}
          {locked ? (
            <p className="small">This day is closed. Ask the owner if it needs a change.</p>
          ) : (
            <form action={saveClosing} style={{ display: "grid", gap: 10 }}>
              <input type="hidden" name="date" value={date} />
              <label>Opening cash (Rp)
                <input name="opening" inputMode="numeric" defaultValue={opening} required />
                {!c && pos.previousClose && <span className="small">From the count on {formatDate(pos.previousClose.business_date)}</span>}
              </label>
              <label>Cash counted in the drawer now (Rp)<input name="counted" inputMode="numeric" defaultValue={c?.counted_cash ?? ""} required /></label>
              <label>Note (optional)<input name="note" defaultValue={c?.note ?? ""} placeholder="Why is there a difference?" /></label>
              <button className="primary" type="submit">{c ? "Save again" : "Close day"}</button>
            </form>
          )}
        </div>
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Cashier sales by payment</h2>
          <table>
            <tbody>
              {payments.map((p) => (
                <tr key={p.payment}><td>{PAYMENT_LABEL[p.payment as Payment]}</td><td className="num">{p.orders}</td><td className="num">{formatRp(p.total)}</td></tr>
              ))}
              {payments.length === 0 && <tr><td className="muted">No sales on this day.</td></tr>}
            </tbody>
          </table>
          <p className="small muted">QRIS and transfer go to the bank, so they are not in the drawer.</p>
        </div>
      </div>

      {history.length > 0 && (
        <>
          <h2>Recent closings</h2>
          <div className="panel table-wrap">
            <table>
              <thead><tr><th>Date</th><th className="num">Expected</th><th className="num">Counted</th><th className="num">Difference</th><th>By</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.d}>
                    <td><a href={`/closing?date=${h.d}`}>{formatDate(h.d)}</a></td>
                    <td className="num">{formatRp(h.expected_cash)}</td>
                    <td className="num">{formatRp(h.counted_cash)}</td>
                    <td className={`num ${h.difference === 0 ? "good" : "bad"}`}>{formatRp(h.difference)}</td>
                    <td>{h.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
