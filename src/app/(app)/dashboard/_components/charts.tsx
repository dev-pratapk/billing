"use client";

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/*
 * Chart surfaces, from the reference palette (src/app/globals.css defines --chart-* tokens).
 * Light: blue slot #257de0 for sales, the validator's contrast WARN means every chart also has
 * direct value labels and a table view (see the parent page).
 */

const money = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export function SalesLine({ data }: { data: { day: string; sales: number; bills: number }[] }) {
  const short = (d: string) => d.slice(5).replace("-", " ");
  return (
    <div className="h-64 w-full" role="img" aria-label="Sales per day for the last 30 days">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="day" tickFormatter={short} tick={{ fill: "var(--chart-text)", fontSize: 11 }} interval="preserveStartEnd" minTickGap={24} tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} />
          <YAxis tickFormatter={money} tick={{ fill: "var(--chart-text)", fontSize: 11 }} width={70} tickLine={false} axisLine={false} />
          <Tooltip
            formatter={(v) => money(Number(v))}
            labelFormatter={(d) => String(d)}
            contentStyle={{ background: "var(--chart-surface)", border: "1px solid var(--chart-grid)", color: "var(--chart-text-strong)" }}
          />
          <Line type="monotone" dataKey="sales" name="Sales" stroke="var(--chart-series-1)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HorizontalBars({
  data,
  label,
  valueFormat = money,
}: {
  data: { name: string; value: number }[];
  label: string;
  valueFormat?: (v: number) => string;
}) {
  return (
    <div className="w-full" style={{ height: Math.max(160, data.length * 36 + 24) }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 64, bottom: 0, left: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={120} tick={{ fill: "var(--chart-text)", fontSize: 12 }} tickLine={false} axisLine={false} />
          <Tooltip
            formatter={(v) => valueFormat(Number(v))}
            cursor={{ fill: "var(--chart-grid)", opacity: 0.4 }}
            contentStyle={{ background: "var(--chart-surface)", border: "1px solid var(--chart-grid)", color: "var(--chart-text-strong)" }}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={18} label={{ position: "right", fill: "var(--chart-text)", fontSize: 12, formatter: (v) => valueFormat(Number(v)) }}>
            {data.map((d) => (
              <Cell key={d.name} fill="var(--chart-series-1)" />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
