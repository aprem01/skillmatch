import { describe, expect, it } from "vitest";
import { parsePay, payProblem } from "./job-pay";

describe("parsePay", () => {
  it("reads one amount, with symbols, commas or k", () => {
    expect(parsePay("$24", "hour")).toEqual({ payMin: 2400, payMax: 2400 });
    expect(parsePay("24.50/hr", "hour")).toEqual({ payMin: 2450, payMax: 2450 });
    expect(parsePay("$80,000", "year")).toEqual({ payMin: 3846, payMax: 3846 });
    expect(parsePay("80k", "year")).toEqual({ payMin: 3846, payMax: 3846 });
    expect(parsePay("5200", "month")).toEqual({ payMin: 3000, payMax: 3000 });
  });
  it("reads a range as a range, not one huge number", () => {
    expect(parsePay("$24-$30", "hour")).toEqual({ payMin: 2400, payMax: 3000 });
    expect(parsePay("$24 to 30", "hour")).toEqual({ payMin: 2400, payMax: 3000 });
  });
  it("finds nothing in text without an amount", () => {
    expect(parsePay("", "hour")).toBeNull();
    expect(parsePay("DOE", "year")).toBeNull();
  });
});

describe("payProblem", () => {
  it("needs a real hourly figure", () => {
    expect(payProblem(2400, 2400)).toBeNull();
    expect(payProblem(2400, null)).toBeNull();
    for (const bad of [null, undefined, 0, -5, "2400", NaN]) expect(payProblem(bad, bad)).toMatch(/base pay/);
  });
  it("catches the wrong period: $24 a year, $80,000 an hour", () => {
    expect(payProblem(1, 1)).toMatch(/period/);
    expect(payProblem(8000000, 8000000)).toMatch(/period/);
    expect(payProblem(3000, 2400)).toMatch(/period/);
  });
});
