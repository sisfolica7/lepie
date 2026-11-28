import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getMenu, getSettings } from "@/lib/data";
import { formatTime, jakartaDate } from "@/lib/dates";
import { CHANNEL_LABEL, PAYMENT_LABEL, formatRp, type Channel, type Payment } from "@/lib/money";
import { Cashier } from "./cashier";
import { voidOrder } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function PosPage({ searchParams }: { searchParams: FlashParams }) {
  const user = await requireUser();
  const { ok, error } = await searchParams;
  const today = jakartaDate();
  const [menu, settings, orders] = await Promise.all([
    getMenu(),
    getSettings(),
    sql<{ id: number; created_at: Date; channel: Channel; payment: Payment; total: number; voided: boolean; items: string; cashier: string | null }[]>`
      select o.id, o.created_at, o.channel, o.payment, o.total, o.voided, u.name as cashier,
        string_agg(oi.qty || '× ' || oi.name, ', ' order by oi.id) as items
      from orders o left join order_items oi on oi.order_id = o.id left join users u on u.id = o.cashier_id
      where o.business_date = ${today}
      group by o.id, u.name order by o.id desc limit 100`,
  ]);
  const live = orders.filter((o) => !o.voided);
  const todayTotal = live.reduce((a, o) => a + o.total, 0);

  return (
    <>
      <Flash ok={ok} error={error} />
      <Cashier
        menu={menu}
        taxRateBps={settings.pbjt_rate_bps}
        pricesIncludeTax={settings.prices_include_tax}
        taxOnGrab={settings.pbjt_on_grab}
        taxOnGofood={settings.pbjt_on_gofood}
      />
      <h2>
        Today&apos;s orders <span className="muted small">{live.length} orders · {formatRp(todayTotal)}</span>
      </h2>
      <div className="panel table-wrap">
        <table>
          <thead>
            <tr><th>#</th><th>Time</th><th>Channel</th><th>Payment</th><th>Items</th><th className="num">Total</th><th></th></tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} style={o.voided ? { opacity: 0.5, textDecoration: "line-through" } : undefined}>
                <td>{o.id}</td>
                <td>{formatTime(o.created_at)}</td>
                <td>{CHANNEL_LABEL[o.channel]}</td>
                <td>{PAYMENT_LABEL[o.payment]}</td>
                <td className="small">{o.items}</td>
                <td className="num">{formatRp(o.total)}</td>
                <td>
                  {user.role === "owner" && !o.voided && (
                    <form action={voidOrder}>
                      <input type="hidden" name="id" value={o.id} />
                      <button className="danger small" type="submit">Void</button>
                    </form>
                  )}
                  {o.voided && <span className="small">voided</span>}
                </td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr><td colSpan={7} className="muted">No orders yet today.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
