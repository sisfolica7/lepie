// Pure helpers: no database access, safe to import anywhere (including tests and client code).

export type Channel = "dine_in" | "takeaway" | "grabfood" | "gofood";
export type Payment = "cash" | "qris" | "transfer" | "grab" | "gofood";

export const CHANNELS: Channel[] = ["dine_in", "takeaway", "grabfood", "gofood"];
export const CHANNEL_LABEL: Record<Channel, string> = {
  dine_in: "Dine-in",
  takeaway: "Takeaway",
  grabfood: "GrabFood",
  gofood: "GoFood",
};
export const PAYMENT_LABEL: Record<Payment, string> = {
  cash: "Cash",
  qris: "QRIS",
  transfer: "Transfer",
  grab: "Grab (paid in app)",
  gofood: "GoFood (paid in app)",
};

export const EXPENSE_CATEGORIES = [
  "Bahan baku (ingredients)",
  "Kemasan (packaging)",
  "Gaji (salary)",
  "Sewa (rent)",
  "Listrik & air (utilities)",
  "Gas",
  "Internet & pulsa",
  "Perawatan (maintenance)",
  "Marketing",
  "Lainnya (other)",
] as const;

export function formatRp(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}Rp${Math.abs(Math.round(n)).toLocaleString("id-ID")}`;
}

/** Parses "15.000", "15000", "Rp 15.000" into 15000. Returns NaN when empty or invalid. */
export function parseRp(input: string | null | undefined): number {
  if (input == null) return NaN;
  const cleaned = String(input).replace(/rp/i, "").replace(/[.\s]/g, "").replace(",", ".");
  if (cleaned === "" || !/^-?\d+(\.\d+)?$/.test(cleaned)) return NaN;
  return Math.round(Number(cleaned));
}

/**
 * PBJT for an amount. With tax-inclusive prices the tax is already inside the amount
 * (10% rate: tax = amount x 10/110). With tax-exclusive prices it is added on top.
 */
export function computeTax(amount: number, rateBps: number, inclusive: boolean) {
  if (rateBps <= 0 || amount === 0) return { tax: 0, total: amount, base: amount };
  if (inclusive) {
    const tax = Math.round((amount * rateBps) / (10000 + rateBps));
    return { tax, total: amount, base: amount - tax };
  }
  const tax = Math.round((amount * rateBps) / 10000);
  return { tax, total: amount + tax, base: amount };
}

export function priceFor(
  item: { price_instore: number; price_grab: number; price_gofood: number | null },
  channel: Channel,
): number {
  if (channel === "grabfood") return item.price_grab;
  if (channel === "gofood") return item.price_gofood ?? item.price_grab;
  return item.price_instore;
}

export function isTaxable(
  channel: Channel,
  s: { pbjt_on_grab: boolean; pbjt_on_gofood: boolean },
): boolean {
  if (channel === "grabfood") return s.pbjt_on_grab;
  if (channel === "gofood") return s.pbjt_on_gofood;
  return true;
}
