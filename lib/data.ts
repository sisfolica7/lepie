import "server-only";
import { sql } from "./db";
import { type Channel, CHANNELS, computeTax } from "./money";

export type Settings = {
  cafe_name: string;
  pbjt_rate_bps: number;
  prices_include_tax: boolean;
  pbjt_on_grab: boolean;
  pbjt_on_gofood: boolean;
  grab_commission_bps: number;
  gofood_commission_bps: number;
  default_opening_cash: number;
};

export async function getSettings(): Promise<Settings> {
  const [s] = await sql<Settings[]>`select cafe_name, pbjt_rate_bps, prices_include_tax, pbjt_on_grab, pbjt_on_gofood,
    grab_commission_bps, gofood_commission_bps, default_opening_cash from settings where id = 1`;
  return s;
}

export type MenuItem = {
  id: number;
  category_id: number | null;
  category: string | null;
  name: string;
  price_instore: number;
  price_grab: number;
  price_gofood: number | null;
  active: boolean;
  sort: number;
};

export async function getMenu(includeInactive = false): Promise<MenuItem[]> {
  return sql<MenuItem[]>`
    select m.id, m.category_id, c.name as category, m.name, m.price_instore, m.price_grab, m.price_gofood, m.active, m.sort
    from menu_items m left join categories c on c.id = m.category_id
    where ${includeInactive} or m.active
    order by c.sort nulls last, c.name, m.sort, m.name`;
}

export async function getCategories() {
  return sql<{ id: number; name: string; sort: number }[]>`select id, name, sort from categories order by sort, name`;
}

// ---------- Sales by channel ----------

export type Source = "cashier" | "grab_report" | "gofood_total" | "estimate";
export type ChannelDay = {
  date: string;
  channel: Channel;
  orders: number;
  gross: number; // what customers paid, PBJT included
  tax: number; // PBJT inside gross
  fees: number; // platform commission and fees
  net: number; // gross - fees: what the cafe receives
  source: Source;
};

const CANCELLED = "batal|cancel|gagal|fail";

/**
 * Sales per day per channel.
 * - Dine-in and takeaway come from the cashier screen.
 * - GrabFood uses the imported Grab report for any day that has one (exact fees and payout);
 *   otherwise orders tapped on the cashier screen, with fees estimated from the commission setting.
 * - GoFood uses the daily total typed in for that day; otherwise cashier orders, estimated the same way.
 */
export async function salesByChannelDay(from: string, to: string): Promise<ChannelDay[]> {
  const s = await getSettings();
  const [pos, grab, gofood] = await Promise.all([
    sql<{ d: string; channel: Channel; orders: number; gross: number; tax: number }[]>`
      select business_date::text as d, channel, count(*)::int as orders, sum(total)::bigint as gross, sum(tax)::bigint as tax
      from orders where not voided and business_date between ${from} and ${to}
      group by 1, 2`,
    sql<{ d: string; orders: number; gross: number; fees: number; payout: number }[]>`
      select business_date::text as d,
        count(distinct coalesce(order_id, transaction_id)) filter (where category ilike 'pembayaran')::int as orders,
        sum(net_sales)::bigint as gross, sum(commission + other_fees)::bigint as fees, sum(payout)::bigint as payout
      from grab_transactions
      where business_date between ${from} and ${to} and status !~* ${CANCELLED}
      group by 1`,
    sql<{ d: string; orders_count: number; gross: number; commission: number; payout: number }[]>`
      select business_date::text as d, orders_count, gross, commission, payout
      from gofood_daily where business_date between ${from} and ${to}`,
  ]);

  const out: ChannelDay[] = [];
  const grabDays = new Map(grab.map((g) => [g.d, g]));
  const gofoodDays = new Map(gofood.map((g) => [g.d, g]));

  for (const p of pos) {
    if (p.channel === "grabfood" && grabDays.has(p.d)) continue;
    if (p.channel === "gofood" && gofoodDays.has(p.d)) continue;
    const online = p.channel === "grabfood" || p.channel === "gofood";
    const bps = p.channel === "grabfood" ? s.grab_commission_bps : s.gofood_commission_bps;
    const fees = online ? Math.round((p.gross * bps) / 10000) : 0;
    out.push({ date: p.d, channel: p.channel, orders: p.orders, gross: p.gross, tax: p.tax, fees, net: p.gross - fees, source: online ? "estimate" : "cashier" });
  }
  for (const g of grab) {
    const tax = s.pbjt_on_grab ? computeTax(g.gross, s.pbjt_rate_bps, true).tax : 0;
    out.push({ date: g.d, channel: "grabfood", orders: g.orders, gross: g.gross, tax, fees: g.fees, net: g.payout, source: "grab_report" });
  }
  for (const g of gofood) {
    const tax = s.pbjt_on_gofood ? computeTax(g.gross, s.pbjt_rate_bps, true).tax : 0;
    out.push({ date: g.d, channel: "gofood", orders: g.orders_count, gross: g.gross, tax, fees: g.commission, net: g.payout, source: "gofood_total" });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel));
  return out;
}

export type Totals = { orders: number; gross: number; tax: number; fees: number; net: number };
export function sumRows(rows: Totals[]): Totals {
  return rows.reduce(
    (t, r) => ({ orders: t.orders + r.orders, gross: t.gross + r.gross, tax: t.tax + r.tax, fees: t.fees + r.fees, net: t.net + r.net }),
    { orders: 0, gross: 0, tax: 0, fees: 0, net: 0 },
  );
}

export function byChannel(rows: ChannelDay[]): (Totals & { channel: Channel; sources: Source[] })[] {
  return CHANNELS.map((channel) => {
    const rs = rows.filter((r) => r.channel === channel);
    return { channel, ...sumRows(rs), sources: [...new Set(rs.map((r) => r.source))] };
  });
}

export async function paymentsSplit(from: string, to: string) {
  return sql<{ payment: string; orders: number; total: number }[]>`
    select payment, count(*)::int as orders, sum(total)::bigint as total
    from orders where not voided and business_date between ${from} and ${to}
    group by 1 order by 3 desc`;
}

export async function itemSales(from: string, to: string) {
  return sql<{ name: string; channel: Channel; qty: number; revenue: number }[]>`
    select oi.name, o.channel, sum(oi.qty)::int as qty, sum(oi.line_total)::bigint as revenue
    from order_items oi join orders o on o.id = oi.order_id
    where not o.voided and o.business_date between ${from} and ${to}
    group by 1, 2 order by 1`;
}

export async function expensesByCategory(from: string, to: string) {
  return sql<{ category: string; total: number; count: number }[]>`
    select category, sum(amount)::bigint as total, count(*)::int as count
    from expenses where expense_date between ${from} and ${to}
    group by 1 order by 2 desc`;
}

// ---------- Cash drawer ----------

export async function cashPosition(date: string) {
  const s = await getSettings();
  const [[sales], [exp], [closing], [prev]] = await Promise.all([
    sql<{ total: number }[]>`select coalesce(sum(total), 0)::bigint as total from orders
      where not voided and payment = 'cash' and business_date = ${date}`,
    sql<{ total: number }[]>`select coalesce(sum(amount), 0)::bigint as total from expenses
      where paid_from = 'cash_drawer' and expense_date = ${date}`,
    sql<ClosingRow[]>`select c.*, c.business_date::text as business_date, u.name as closed_by_name
      from cash_closings c left join users u on u.id = c.closed_by where c.business_date = ${date}`,
    sql<{ counted_cash: number; business_date: string }[]>`select counted_cash, business_date::text from cash_closings
      where business_date < ${date} order by business_date desc limit 1`,
  ]);
  const suggestedOpening = prev?.counted_cash ?? s.default_opening_cash;
  return { cashSales: sales.total, cashExpenses: exp.total, closing: closing ?? null, suggestedOpening, previousClose: prev ?? null };
}

export type ClosingRow = {
  business_date: string;
  opening_cash: number;
  cash_sales: number;
  cash_expenses: number;
  expected_cash: number;
  counted_cash: number;
  difference: number;
  note: string | null;
  closed_by_name: string | null;
  closed_at: Date;
};
