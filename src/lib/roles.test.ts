import { describe, expect, it } from "vitest";
import { canCancelBill, canRefund, isOwnerOnlyPath, isRole } from "./roles";

describe("roles", () => {
  it("knows the two roles", () => {
    expect(isRole("owner")).toBe(true);
    expect(isRole("staff")).toBe(true);
    expect(isRole("admin")).toBe(false);
    expect(isRole(undefined)).toBe(false);
  });
  it("refunds: owner always, staff only when allowed", () => {
    expect(canRefund("owner", "owner")).toBe(true);
    expect(canRefund("staff", "owner")).toBe(false);
    expect(canRefund("staff", "anyone")).toBe(true);
  });
  it("only the owner cancels bills", () => {
    expect(canCancelBill("owner")).toBe(true);
    expect(canCancelBill("staff")).toBe(false);
  });
  it("owner-only pages", () => {
    expect(isOwnerOnlyPath("/settings")).toBe(true);
    expect(isOwnerOnlyPath("/settings/staff")).toBe(true);
    expect(isOwnerOnlyPath("/dashboard")).toBe(true);
    expect(isOwnerOnlyPath("/")).toBe(false);
    expect(isOwnerOnlyPath("/bills")).toBe(false);
    expect(isOwnerOnlyPath("/settingsx")).toBe(false);
  });
});
