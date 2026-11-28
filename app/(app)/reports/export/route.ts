import { getUser } from "@/lib/auth";
import { salesByChannelDay } from "@/lib/data";
import { isYmd } from "@/lib/dates";
import { CHANNEL_LABEL } from "@/lib/money";
import { itemsReport, profitAndLoss } from "@/lib/report-builders";

export const dynamic = "force-dynamic";

function csv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM so Excel opens the file as UTF-8.
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.role !== "owner") return new Response("Not allowed", { status: 403 });
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isYmd(from) || !isYmd(to)) return new Response("from and to must be YYYY-MM-DD", { status: 400 });

  let rows: (string | number)[][];
  if (type === "items") {
    const items = await itemsReport(from, to);
    rows = [["Item", "Qty", "Sales (Rp)"], ...items.map((i) => [i.name, i.qty, i.revenue])];
  } else if (type === "pnl") {
    const p = await profitAndLoss(from, to);
    rows = [
      ["Line", "Amount (Rp)"],
      ...p.channels.map((c) => [`Sales ${CHANNEL_LABEL[c.channel]}`, c.gross]),
      ["Total sales", p.totals.gross],
      ["PBJT collected", -p.totals.tax],
      ["Sales before tax", p.salesExTax],
      ...p.channels.filter((c) => c.fees).map((c) => [`${CHANNEL_LABEL[c.channel]} fees`, -c.fees]),
      ["Revenue after platform fees", p.afterFees],
      ...p.expenses.map((e) => [e.category, -e.total]),
      ["Total expenses", -p.expenseTotal],
      ["Profit", p.profit],
    ];
  } else {
    const days = await salesByChannelDay(from, to);
    rows = [
      ["Date", "Channel", "Orders", "Sales (Rp)", "PBJT (Rp)", "Platform fees (Rp)", "Cafe receives (Rp)", "Source"],
      ...days.map((d) => [d.date, CHANNEL_LABEL[d.channel], d.orders, d.gross, d.tax, d.fees, d.net, d.source]),
    ];
  }
  return new Response(csv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="lepie-${type ?? "channels"}-${from}-to-${to}.csv"`,
    },
  });
}
