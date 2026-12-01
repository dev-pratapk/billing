import { describe, expect, it } from "vitest";
import { istDayEnd, istDayStart, istToday } from "./dates";

describe("Kolkata day boundaries", () => {
  it("a day starts at 00:00 IST, which is the previous day 18:30 UTC", () => {
    expect(istDayStart("2026-12-01")?.toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });
  it("a day ends at 23:59:59.999 IST", () => {
    expect(istDayEnd("2026-12-01")?.toISOString()).toBe("2026-12-01T18:29:59.999Z");
  });
  it("refuses anything that is not a date", () => {
    expect(istDayStart("01/12/2026")).toBeNull();
    expect(istDayEnd("2026-13-45x")).toBeNull();
  });
  it("today in Kolkata differs from UTC near midnight", () => {
    // 20:00 UTC on 30 Nov is 01:30 IST on 1 Dec
    expect(istToday(new Date("2026-11-30T20:00:00.000Z"))).toBe("2026-12-01");
  });
});
