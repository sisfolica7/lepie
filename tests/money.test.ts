import { describe, expect, it } from "vitest";
import { computeTax, parseRp, priceFor, formatRp } from "../lib/money";
import { parseGrabDate, monthRange, addDays } from "../lib/dates";

describe("computeTax", () => {
  it("takes 10/110 out of tax-inclusive prices (plan example)", () => {
    expect(computeTax(154_000_000, 1000, true)).toEqual({ tax: 14_000_000, total: 154_000_000, base: 140_000_000 });
  });
  it("adds tax on top of tax-exclusive prices", () => {
    expect(computeTax(50_000, 1000, false)).toEqual({ tax: 5_000, total: 55_000, base: 50_000 });
  });
  it("is zero when the rate is zero", () => {
    expect(computeTax(50_000, 0, true).tax).toBe(0);
  });
});

describe("parseRp", () => {
  it("reads Indonesian-formatted amounts", () => {
    expect(parseRp("15.000")).toBe(15000);
    expect(parseRp("Rp 1.250.000")).toBe(1250000);
    expect(parseRp("42500")).toBe(42500);
    expect(Number.isNaN(parseRp(""))).toBe(true);
    expect(Number.isNaN(parseRp("abc"))).toBe(true);
  });
  it("formats rupiah", () => {
    expect(formatRp(42500)).toBe("Rp42.500");
    expect(formatRp(-8500)).toBe("-Rp8.500");
  });
});

describe("priceFor", () => {
  const item = { price_instore: 12000, price_grab: 15000, price_gofood: null };
  it("picks the channel price and falls back to Grab for GoFood", () => {
    expect(priceFor(item, "dine_in")).toBe(12000);
    expect(priceFor(item, "grabfood")).toBe(15000);
    expect(priceFor(item, "gofood")).toBe(15000);
    expect(priceFor({ ...item, price_gofood: 16000 }, "gofood")).toBe(16000);
  });
});

describe("dates", () => {
  it("parses Grab report dates as Jakarta time", () => {
    expect(parseGrabDate("11 Oct 2026 12:16 PM")).toBe("2026-10-11T12:16:00+07:00");
    expect(parseGrabDate("11 Oct 2026 12:05 AM")).toBe("2026-10-11T00:05:00+07:00");
    expect(parseGrabDate("12/10/2026 02:38")).toBe("2026-10-12T02:38:00+07:00");
    expect(parseGrabDate("nonsense")).toBeNull();
  });
  it("does month and day math", () => {
    expect(monthRange("2026-02-14")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
