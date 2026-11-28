import "server-only";
import { byChannel, expensesByCategory, getSettings, itemSales, salesByChannelDay, sumRows } from "./data";
import { CHANNEL_LABEL, type Channel } from "./money";

export async function profitAndLoss(from: string, to: string) {
  const [days, expenses] = await Promise.all([salesByChannelDay(from, to), expensesByCategory(from, to)]);
  const channels = byChannel(days);
  const t = sumRows(days);
  const salesExTax = t.gross - t.tax;
  const afterFees = salesExTax - t.fees;
  const expenseTotal = expenses.reduce((a, e) => a + e.total, 0);
  const estimated = days.some((d) => d.source === "estimate");
  return { channels, totals: t, salesExTax, afterFees, expenses, expenseTotal, profit: afterFees - expenseTotal, estimated };
}

export async function itemsReport(from: string, to: string) {
  const rows = await itemSales(from, to);
  const map = new Map<string, { name: string; qty: number; revenue: number; byChannel: Partial<Record<Channel, number>> }>();
  for (const r of rows) {
    const e = map.get(r.name) ?? { name: r.name, qty: 0, revenue: 0, byChannel: {} };
    e.qty += r.qty;
    e.revenue += r.revenue;
    e.byChannel[r.channel] = (e.byChannel[r.channel] ?? 0) + r.qty;
    map.set(r.name, e);
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
}

export async function taxReport(from: string, to: string) {
  const [s, days] = await Promise.all([getSettings(), salesByChannelDay(from, to)]);
  const taxable = days.filter((d) => d.tax > 0);
  const channels = byChannel(taxable);
  const t = sumRows(taxable);
  return { settings: s, channels, totals: t, base: t.gross - t.tax };
}

export function channelName(c: Channel) {
  return CHANNEL_LABEL[c];
}
