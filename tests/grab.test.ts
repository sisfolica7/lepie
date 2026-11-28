import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseGrabReport, isCancelled } from "../lib/grab";

// The header row matches the real GrabMerchant export (Transaksi sheet, 68 columns);
// the values are made up, shaped like the sample report from 11 Oct 2026.
const HEADERS = ["Nama Merchant", "ID Merchant", "Nama toko", "ID toko", "Diperbarui Pada", "Tanggal dibuat", "Jenis", "Kategori", "Akun penerima / Sumber dana", "Subkategori", "Status", "ID transaksi", "ID Transaksi yang Dihubungkan", "ID transaksi partner 1", "ID transaksi partner 2", "ID pesanan panjang", "ID pesanan pendek", "Kode booking", "Saluran pesanan", "Jenis pesanan", "Metode pembayaran", "ID terminal", "Saluran", "Tipe promo", "Biaya Grab (%)", "Pengali Poin", "Poin yang Diberikan", "ID pencairan dana", "Tanggal transfer", "Jumlah", "Pajak atas pesanan", "Biaya kemasan", "Biaya untuk Konsumen yang Tidak Ikut Keanggotaan", "Biaya layanan restoran", "Promo", "Diskon (Dibiayai Merchant)", "Diskon Ongkos Kirim (Dibiayai Merchant)", "Ongkos Kirim yang Ditanggung Merchant (untuk Toko Online Grab)", "Ongkos Kirim yang Ditanggung Merchant (Pengantaran oleh Merchant)", "Biaya Layanan Pengiriman GrabExpress", "Penjualan bersih", "Nilai MDR bersih", "Pajak MDR", "Biaya Grab", "Biaya sukses pemasaran", "Biaya layanan pengantaran", "Biaya jasa saluran", "Biaya jasa", "Step-up commission", "Biaya jasa GrabKitchen", "Biaya jasa lain dari GrabKitchen", "Pajak pemotongan", "Total", "Pajak atas MDR (%)", "Biaya layanan pengantaran (%)", "Biaya jasa saluran (%)", "Biaya jasa (%)", "Pajak atas atribusi layanan GrabFood/GrabMart, penyesuaian, dan iklan", "Pajak atas total biaya jasa GrabKitchen", "Alasan pembatalan", "Dibatalkan oleh", "Alasan pengembalian dana", "Deskripsi", "Kelompok insiden", "Nama insiden", "Item yang terdampak", "Link untuk banding", "Status banding"];

function row(values: Record<string, unknown>) {
  return HEADERS.map((h) => (h in values ? values[h] : null));
}

export async function makeGrabFile(rows: Record<string, unknown>[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Ringkasan").addRow(["Laporan GrabMerchant"]);
  const ws = wb.addWorksheet("Transaksi");
  ws.addRow(HEADERS);
  rows.forEach((r) => ws.addRow(row(r)));
  wb.addWorksheet("Pembayaran").addRow(["Tanggal"]);
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export const SAMPLE_ORDER = {
  "Tanggal dibuat": "11 Oct 2026 12:16 PM",
  Jenis: "GrabFood",
  Kategori: "Pembayaran",
  Status: "Ditransfer",
  "ID transaksi": "TX-1001",
  "ID pesanan panjang": "000000000001-TESTORDER1",
  "ID pesanan pendek": "GF-113",
  "ID pencairan dana": "PAYOUT-1",
  "Tanggal transfer": "12 Oct 2026 2:38 AM",
  Jumlah: 42500,
  "Penjualan bersih": 42500,
  "Biaya jasa": -8500,
  "Pajak pemotongan": 0,
  Total: 34000,
};

describe("parseGrabReport", () => {
  it("reads an order with its fee and payout", async () => {
    const file = await makeGrabFile([SAMPLE_ORDER]);
    const { rows, skipped } = await parseGrabReport(file);
    expect(skipped).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      transaction_id: "TX-1001",
      short_order_id: "GF-113",
      business_date: "2026-10-11",
      created_at: "2026-10-11T12:16:00+07:00",
      order_value: 42500,
      net_sales: 42500,
      commission: 8500,
      other_fees: 0,
      payout: 34000,
      payout_id: "PAYOUT-1",
    });
  });

  it("puts every other deduction in other_fees", async () => {
    const file = await makeGrabFile([{ ...SAMPLE_ORDER, "ID transaksi": "TX-2", "Biaya sukses pemasaran": -2000, Total: 32000 }]);
    const { rows } = await parseGrabReport(file);
    expect(rows[0].other_fees).toBe(2000);
    expect(rows[0].commission).toBe(8500);
  });

  it("reads amounts stored as text", async () => {
    const file = await makeGrabFile([{ ...SAMPLE_ORDER, Jumlah: "42.500", "Penjualan bersih": "42.500", "Biaya jasa": "-8.500", Total: "34.000" }]);
    const { rows } = await parseGrabReport(file);
    expect(rows[0]).toMatchObject({ net_sales: 42500, commission: 8500, payout: 34000 });
  });

  it("rejects a file that is not a Grab report", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Sheet1").addRow(["hello"]);
    const file = new Uint8Array(await wb.xlsx.writeBuffer());
    await expect(parseGrabReport(file)).rejects.toThrow(/Transaksi/);
  });

  it("detects cancelled orders", () => {
    expect(isCancelled("Dibatalkan")).toBe(true);
    expect(isCancelled("Ditransfer")).toBe(false);
  });
});
