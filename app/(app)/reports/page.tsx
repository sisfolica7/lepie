import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { byChannel, cashPosition, expensesByCategory, paymentsSplit, salesByChannelDay, sumRows, type ChannelDay, type Source } from "@/lib/data";
import { addDays, formatDate, isYmd, jakartaDate, monthRange } from "@/lib/dates";
import { CHANNEL_LABEL, CHANNELS, PAYMENT_LABEL, formatRp, type Payment } from "@/lib/money";
import { itemsReport, profitAndLoss, taxReport } from "@/lib/report-builders";

export const dynamic = "force-dynamic";

const TABS = [
  ["daily", "Daily"],
  ["channels", "By channel"],
  ["items", "By item"],
  ["pnl", "Profit & loss"],
  ["tax", "PBJT tax"],
] as const;
type Tab = (typeof TABS)[number][0];

const SOURCE_LABEL: Record<Source, string> = {
  cashier: "cashier screen",
  grab_report: "Grab report",
  gofood_total: "GoFood daily total",
  estimate: "cashier screen, fees estimated",
};

type SP = Promise<{ tab?: string; date?: string; from?: string; to?: string }>;

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  await requireUser("owner");
  const sp = await searchParams;
  const tab: Tab = (TABS.map((t) => t[0]) as string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "daily";
  const today = jakartaDate();
  const month = monthRange(today);
  const from = isYmd(sp.from) ? sp.from : month.from;
  const to = isYmd(sp.to) ? sp.to : today;
  const date = isYmd(sp.date) ? sp.date : today;

  return (
    <>
      <h1>Reports</h1>
      <div className="tabs">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/reports?tab=${k}&from=${from}&to=${to}&date=${date}`} className={k === tab ? "active" : ""}>{label}</Link>
        ))}
      </div>
      {tab === "daily" ? (
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="hidden" name="tab" value="daily" />
          <Link className="btn" href={`/reports?tab=daily&date=${addDays(date, -1)}`}>←</Link>
          <input type="date" name="date" defaultValue={date} />
          <Link className="btn" href={`/reports?tab=daily&date=${addDays(date, 1)}`}>→</Link>
          <button type="submit">Show</button>
        </form>
      ) : (
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="hidden" name="tab" value={tab} />
          <label>From<input type="date" name="from" defaultValue={from} /></label>
          <label>To<input type="date" name="to" defaultValue={to} /></label>
          <button type="submit">Show</button>
          {tab !== "tax" && <a className="btn" href={`/reports/export?type=${tab}&from=${from}&to=${to}`}>Download CSV</a>}
        </form>
      )}
      {tab === "daily" && <Daily date={date} />}
      {tab === "channels" && <Channels from={from} to={to} />}
      {tab === "items" && <Items from={from} to={to} />}
      {tab === "pnl" && <Pnl from={from} to={to} />}
      {tab === "tax" && <Tax from={from} to={to} />}
    </>
  );
}

function ChannelTable({ rows }: { rows: ReturnType<typeof byChannel> }) {
  const t = sumRows(rows);
  return (
    <div className="panel table-wrap">
      <table>
        <thead>
          <tr><th>Channel</th><th className="num">Orders</th><th className="num">Sales</th><th className="num">PBJT inside</th><th className="num">Platform fees</th><th className="num">Cafe receives</th><th>Source</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.channel}>
              <td>{CHANNEL_LABEL[r.channel]}</td>
              <td className="num">{r.orders}</td>
              <td className="num">{formatRp(r.gross)}</td>
              <td className="num">{formatRp(r.tax)}</td>
              <td className="num">{r.fees ? formatRp(-r.fees) : "–"}</td>
              <td className="num">{formatRp(r.net)}</td>
              <td className="small muted">{r.sources.map((s) => SOURCE_LABEL[s]).join(", ")}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td><td className="num">{t.orders}</td><td className="num">{formatRp(t.gross)}</td><td className="num">{formatRp(t.tax)}</td>
            <td className="num">{formatRp(-t.fees)}</td><td className="num">{formatRp(t.net)}</td><td></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

async function Daily({ date }: { date: string }) {
  const [days, payments, expenses, cash] = await Promise.all([
    salesByChannelDay(date, date),
    paymentsSplit(date, date),
    expensesByCategory(date, date),
    cashPosition(date),
  ]);
  const t = sumRows(days);
  const expenseTotal = expenses.reduce((a, e) => a + e.total, 0);
  return (
    <>
      <h2 style={{ marginTop: 0 }}>{formatDate(date)}</h2>
      <div className="stats">
        <div className="stat"><span>Sales</span><b>{formatRp(t.gross)}</b><span>{t.orders} orders</span></div>
        <div className="stat"><span>Cafe receives</span><b>{formatRp(t.net)}</b><span>after platform fees</span></div>
        <div className="stat"><span>Expenses</span><b>{formatRp(expenseTotal)}</b></div>
        <div className="stat">
          <span>Cash close</span>
          {cash.closing ? (
            <><b className={cash.closing.difference === 0 ? "good" : "bad"}>{cash.closing.difference === 0 ? "Matches" : formatRp(cash.closing.difference)}</b><span>counted {formatRp(cash.closing.counted_cash)}</span></>
          ) : (
            <b className="muted">Not closed</b>
          )}
        </div>
      </div>
      <ChannelTable rows={byChannel(days)} />
      <div className="grid2" style={{ marginTop: 16 }}>
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Cashier sales by payment</h2>
          <table><tbody>
            {payments.map((p) => <tr key={p.payment}><td>{PAYMENT_LABEL[p.payment as Payment]}</td><td className="num">{p.orders}</td><td className="num">{formatRp(p.total)}</td></tr>)}
            {payments.length === 0 && <tr><td className="muted">None.</td></tr>}
          </tbody></table>
        </div>
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>Expenses</h2>
          <table><tbody>
            {expenses.map((e) => <tr key={e.category}><td>{e.category}</td><td className="num">{formatRp(e.total)}</td></tr>)}
            {expenses.length === 0 && <tr><td className="muted">None.</td></tr>}
          </tbody></table>
        </div>
      </div>
    </>
  );
}

async function Channels({ from, to }: { from: string; to: string }) {
  const days = await salesByChannelDay(from, to);
  const dates = [...new Set(days.map((d) => d.date))].sort().reverse();
  const cell = (d: string, c: (typeof CHANNELS)[number]) => days.find((r: ChannelDay) => r.date === d && r.channel === c);
  return (
    <>
      <ChannelTable rows={byChannel(days)} />
      <h2>Per day (sales)</h2>
      <div className="panel table-wrap">
        <table>
          <thead><tr><th>Date</th>{CHANNELS.map((c) => <th key={c} className="num">{CHANNEL_LABEL[c]}</th>)}<th className="num">Total</th><th className="num">Cafe receives</th></tr></thead>
          <tbody>
            {dates.map((d) => {
              const rs = days.filter((r) => r.date === d);
              const t = sumRows(rs);
              return (
                <tr key={d}>
                  <td><Link href={`/reports?tab=daily&date=${d}`}>{formatDate(d)}</Link></td>
                  {CHANNELS.map((c) => <td key={c} className="num">{cell(d, c) ? formatRp(cell(d, c)!.gross) : "–"}</td>)}
                  <td className="num">{formatRp(t.gross)}</td>
                  <td className="num">{formatRp(t.net)}</td>
                </tr>
              );
            })}
            {dates.length === 0 && <tr><td colSpan={7} className="muted">No sales in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Items({ from, to }: { from: string; to: string }) {
  const rows = await itemsReport(from, to);
  return (
    <>
      <p className="small muted">From orders entered on the cashier screen. The Grab report has no item detail, so GrabFood items show here only when the cashier taps the Grab order in.</p>
      <div className="panel table-wrap">
        <table>
          <thead><tr><th>Item</th><th className="num">Qty</th>{CHANNELS.map((c) => <th key={c} className="num">{CHANNEL_LABEL[c]}</th>)}<th className="num">Sales</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td>
                <td className="num"><b>{r.qty}</b></td>
                {CHANNELS.map((c) => <td key={c} className="num">{r.byChannel[c] ?? "–"}</td>)}
                <td className="num">{formatRp(r.revenue)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">No items sold in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Pnl({ from, to }: { from: string; to: string }) {
  const p = await profitAndLoss(from, to);
  const line = (label: string, v: number, opts: { bold?: boolean; indent?: boolean } = {}) => (
    <tr className={opts.bold ? "total" : ""}>
      <td style={opts.indent ? { paddingLeft: 24 } : undefined}>{label}</td>
      <td className="num">{formatRp(v)}</td>
    </tr>
  );
  return (
    <div className="panel" style={{ maxWidth: 560 }}>
      <h2 style={{ marginTop: 0 }}>{formatDate(from)} – {formatDate(to)}</h2>
      <table>
        <tbody>
          {p.channels.filter((c) => c.gross).map((c) => line(`Sales · ${CHANNEL_LABEL[c.channel]}`, c.gross, { indent: true }))}
          {line("Total sales", p.totals.gross, { bold: true })}
          {line("− PBJT collected (owed to the city)", -p.totals.tax, { indent: true })}
          {line("Sales before tax", p.salesExTax, { bold: true })}
          {p.channels.filter((c) => c.fees).map((c) => line(`− ${CHANNEL_LABEL[c.channel]} commission and fees`, -c.fees, { indent: true }))}
          {line("Revenue after platform fees", p.afterFees, { bold: true })}
          {p.expenses.map((e) => line(`− ${e.category}`, -e.total, { indent: true }))}
          {line("Total expenses", -p.expenseTotal, { bold: true })}
          <tr className="total">
            <td>Profit</td>
            <td className={`num ${p.profit >= 0 ? "good" : "bad"}`}>{formatRp(p.profit)}</td>
          </tr>
        </tbody>
      </table>
      <p className="small muted">
        Simple cash-basis view: ingredient purchases count when paid, not when used. Stock and cost of goods come in phase 2.
        {p.estimated && " Some online fees are estimated because that day has no Grab report or GoFood total yet."}
      </p>
    </div>
  );
}

async function Tax({ from, to }: { from: string; to: string }) {
  const r = await taxReport(from, to);
  const s = r.settings;
  return (
    <>
      <div className="stats">
        <div className="stat"><span>Taxable sales (incl. PBJT)</span><b>{formatRp(r.totals.gross)}</b></div>
        <div className="stat"><span>Tax base</span><b>{formatRp(r.base)}</b></div>
        <div className="stat"><span>PBJT {s.pbjt_rate_bps / 100}% to pay</span><b>{formatRp(r.totals.tax)}</b></div>
      </div>
      <ChannelTable rows={r.channels.filter((c) => c.gross)} />
      <p className="small muted">
        Prices are set as {s.prices_include_tax ? "including" : "excluding"} PBJT. GrabFood {s.pbjt_on_grab ? "is" : "is not"} and GoFood{" "}
        {s.pbjt_on_gofood ? "is" : "is not"} counted. Change these in Settings. Confirm the rate and rules with your city&apos;s tax office (BPKD).
      </p>
    </>
  );
}
