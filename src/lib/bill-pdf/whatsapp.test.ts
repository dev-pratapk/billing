import { describe, expect, it } from "vitest";
import { fillTemplate, waLink, waNumber } from "./whatsapp";
import { billFileName, billPdfKey, safeNamePart } from "./names";

describe("message template", () => {
  it("fills the four placeholders", () => {
    const msg = fillTemplate("Hi {name}, bill {invoice_no} ₹{grand_total}: {bill_link}", {
      name: "Priya",
      invoiceNo: "VGR-0013",
      grandTotal: "2160.00",
      billLink: "https://x.test/b/abc",
    });
    expect(msg).toBe("Hi Priya, bill VGR-0013 ₹2,160: https://x.test/b/abc");
  });
  it("uses 'there' when there is no name and keeps paise when present", () => {
    const msg = fillTemplate("Hi {name} {grand_total}", { name: null, invoiceNo: "", grandTotal: "2160.50", billLink: "" });
    expect(msg).toBe("Hi there 2,160.5");
  });
});

describe("WhatsApp numbers", () => {
  it("prefixes India's code to a 10-digit mobile", () => {
    expect(waNumber("9787698830")).toBe("919787698830");
    expect(waNumber("97876-98830")).toBe("919787698830");
    expect(waNumber("123")).toBeNull();
    expect(waNumber(null)).toBeNull();
  });
  it("builds a wa.me link with the encoded message", () => {
    expect(waLink("9787698830", "Hi & bye")).toBe("https://wa.me/919787698830?text=Hi%20%26%20bye");
    expect(waLink(null, "x")).toBeNull();
  });
});

describe("file names and keys", () => {
  it("cleans the customer name for a file name", () => {
    expect(safeNamePart("Priya Sharma!!")).toBe("Priya_Sharma");
    expect(safeNamePart("  ")).toBe("Customer");
    expect(safeNamePart("../../etc")).toBe("etc");
    expect(billFileName("VGR-0001", "Priya S")).toBe("VGR-0001_Priya_S.pdf");
  });
  it("puts bills in a folder per year (Asia/Kolkata)", () => {
    expect(billPdfKey("VGR-0001", "2026-12-31T20:00:00.000Z")).toBe("bills/2027/VGR-0001.pdf");
    expect(billPdfKey("VGR-0002", "2026-06-01T10:00:00.000Z")).toBe("bills/2026/VGR-0002.pdf");
  });
});
