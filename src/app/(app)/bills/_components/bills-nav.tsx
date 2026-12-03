import { SectionNav } from "@/components/section-nav";
import type { Role } from "@/lib/roles";

/** Bills · Returns · Day end · Missing numbers: the bill screens, one tab each. */
export function BillsNav({ current, role }: { current: "bills" | "returns" | "day-end" | "void"; role: Role }) {
  const items = [
    { key: "bills", href: "/bills", label: "All bills" },
    { key: "returns", href: "/bills/returns", label: "Returns" },
    ...(role === "owner" ? [{ key: "day-end", href: "/bills/day-end", label: "Day end" }] : []),
    { key: "void", href: "/bills/void", label: "Missing numbers" },
  ];
  return <SectionNav label="Bill sections" items={items} current={current} />;
}
