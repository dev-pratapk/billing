import { describe, expect, it } from "vitest";
import { productInput } from "./schema";

const variant = (over: Partial<Record<string, string>> = {}) => ({
  size: "",
  color: "Red",
  mrp: "1500",
  sellingPrice: "1200",
  costPrice: "",
  openingStock: "3",
  lowStockThreshold: "",
  ...over,
});

const product = (over: Record<string, unknown> = {}) => ({
  name: "Kanchi Cotton Saree",
  categoryId: "",
  description: "",
  variants: [variant()],
  ...over,
});

describe("productInput", () => {
  it("accepts a valid product and turns money into numbers", () => {
    const r = productInput.parse(product());
    expect(r.variants[0].sellingPrice).toBe(1200);
    expect(r.variants[0].mrp).toBe(1500);
    expect(r.variants[0].costPrice).toBeNull();
    expect(r.variants[0].openingStock).toBe(3);
    expect(r.categoryId).toBeNull();
  });

  it("requires a selling price", () => {
    const r = productInput.safeParse(product({ variants: [variant({ sellingPrice: "" })] }));
    expect(r.success).toBe(false);
  });

  it("rejects money with more than 2 decimals or letters", () => {
    expect(productInput.safeParse(product({ variants: [variant({ sellingPrice: "12.345" })] })).success).toBe(false);
    expect(productInput.safeParse(product({ variants: [variant({ mrp: "abc" })] })).success).toBe(false);
    expect(productInput.safeParse(product({ variants: [variant({ sellingPrice: "899.99" })] })).success).toBe(true);
  });

  it("rejects negative or fractional stock", () => {
    expect(productInput.safeParse(product({ variants: [variant({ openingStock: "-1" })] })).success).toBe(false);
    expect(productInput.safeParse(product({ variants: [variant({ openingStock: "2.5" })] })).success).toBe(false);
  });

  it("needs a name and at least one variant", () => {
    expect(productInput.safeParse(product({ name: " " })).success).toBe(false);
    expect(productInput.safeParse(product({ variants: [] })).success).toBe(false);
  });

  it("refuses two variants with the same size and colour, ignoring case and spaces", () => {
    const r = productInput.safeParse(
      product({ variants: [variant({ color: "Red" }), variant({ color: " red " })] }),
    );
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe("Two rows have the same size and colour");
  });

  it("allows the same colour in different sizes", () => {
    const r = productInput.safeParse(
      product({ variants: [variant({ size: "S" }), variant({ size: "M" })] }),
    );
    expect(r.success).toBe(true);
  });

  it("accepts a valid category uuid only", () => {
    expect(productInput.safeParse(product({ categoryId: "not-a-uuid" })).success).toBe(false);
    expect(
      productInput.safeParse(product({ categoryId: "3f1c5a1e-8d2b-4c7a-9e1f-2a3b4c5d6e7f" })).success,
    ).toBe(true);
  });
});
