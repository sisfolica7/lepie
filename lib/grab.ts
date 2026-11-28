// Reads the GrabMerchant report (.xlsx) exported from the Grab Merchant portal.
// Uses the "Transaksi" sheet: one row per transaction, with columns named in Indonesian.
import ExcelJS from "exceljs";
import { parseGrabDate } from "./dates";

export type GrabRow = {
  transaction_id: string;
  order_id: string | null;
  short_order_id: string | null;
  created_at: string; // ISO with +07:00
  business_date: string; // YYYY-MM-DD, Jakarta
  service: string;
  category: string;
  status: string;
  order_value: number;
  net_sales: number;
  commission: number; // positive
  other_fees: number; // positive (may be negative if Grab adds money back)
  payout: number;
  payout_id: string | null;
  transfer_at: string | null;
  cancel_reason: string | null;
};

export type GrabParseResult = { rows: GrabRow[]; skipped: { row: number; reason: string }[] };

const COL = {
  transactionId: "ID transaksi",
  orderId: "ID pesanan panjang",
  shortOrderId: "ID pesanan pendek",
  createdAt: "Tanggal dibuat",
  service: "Jenis",
  category: "Kategori",
  status: "Status",
  orderValue: "Jumlah",
  netSales: "Penjualan bersih",
  commission: "Biaya jasa",
  total: "Total",
  payoutId: "ID pencairan dana",
  transferAt: "Tanggal transfer",
  cancelReason: "Alasan pembatalan",
} as const;

function cellValue(v: ExcelJS.CellValue): unknown {
  if (v == null) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    if ("result" in v) return (v as { result: unknown }).result;
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join("");
    if ("text" in v) return (v as { text: unknown }).text;
  }
  return v;
}

function num(v: unknown): number {
  if (v == null || v === "") return 0;
  if (typeof v === "number") return v;
  const n = Number(String(v).replace(/[^\d.,-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export async function parseGrabReport(data: ArrayBuffer | Uint8Array): Promise<GrabParseResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as ArrayBuffer);
  const ws = wb.getWorksheet("Transaksi");
  if (!ws) throw new Error('This file has no "Transaksi" sheet. Upload the GrabMerchant report (.xlsx) from the Grab Merchant portal.');

  const header = new Map<string, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const name = str(cellValue(cell.value));
    if (name && !header.has(name)) header.set(name, col);
  });
  for (const required of [COL.transactionId, COL.createdAt, COL.total]) {
    if (!header.has(required)) throw new Error(`The Transaksi sheet is missing the column "${required}". Grab may have changed the report format.`);
  }

  const rows: GrabRow[] = [];
  const skipped: GrabParseResult["skipped"] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (name: string) => {
      const c = header.get(name);
      return c ? cellValue(row.getCell(c).value) : null;
    };
    const transactionId = str(get(COL.transactionId));
    if (!transactionId) {
      if (row.actualCellCount > 0) skipped.push({ row: r, reason: "no transaction id" });
      continue;
    }
    const createdAt = parseGrabDate(get(COL.createdAt));
    if (!createdAt) {
      skipped.push({ row: r, reason: `unreadable date "${String(get(COL.createdAt))}"` });
      continue;
    }
    const netSales = Math.round(num(get(COL.netSales)));
    const payout = Math.round(num(get(COL.total)));
    const commission = Math.round(-num(get(COL.commission)));
    rows.push({
      transaction_id: transactionId,
      order_id: str(get(COL.orderId)),
      short_order_id: str(get(COL.shortOrderId)),
      created_at: createdAt,
      business_date: createdAt.slice(0, 10),
      service: str(get(COL.service)) ?? "GrabFood",
      category: str(get(COL.category)) ?? "",
      status: str(get(COL.status)) ?? "",
      order_value: Math.round(num(get(COL.orderValue))),
      net_sales: netSales,
      commission,
      other_fees: netSales - payout - commission,
      payout,
      payout_id: str(get(COL.payoutId)),
      transfer_at: str(get(COL.transferAt)),
      cancel_reason: str(get(COL.cancelReason)),
    });
  }
  return { rows, skipped };
}

/** A transaction counts as a sale unless it was cancelled. Refunds and adjustments still count as money movements. */
export function isCancelled(status: string): boolean {
  return /batal|cancel|gagal|fail/i.test(status);
}
