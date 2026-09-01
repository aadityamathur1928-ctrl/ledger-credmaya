'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { inr, inrShort, monthShort, monthLabel } from '@/lib/format';

export interface YearPoint {
  month: string;
  income: number;
  expenditure: number;
  surplus: number;
  isOutlierMonth: boolean;
}

/**
 * Income vs expenditure with the surplus overlaid.
 * April must visibly break the pattern — it is labelled, never smoothed away.
 */
export function YearChart({ data }: { data: YearPoint[] }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis
            dataKey="month"
            tickFormatter={monthShort}
            tickLine={false}
            axisLine={{ stroke: 'var(--line)' }}
            tick={{ fill: 'var(--ink-faint)', fontSize: 11.5 }}
            dy={4}
          />
          <YAxis
            tickFormatter={(v: number) => inrShort(v)}
            tickLine={false}
            axisLine={false}
            width={52}
            tick={{ fill: 'var(--ink-faint)', fontSize: 11.5 }}
          />
          <ReferenceLine y={0} stroke="var(--line-strong)" />
          <Tooltip
            cursor={{ fill: 'var(--ground)' }}
            contentStyle={{
              borderRadius: 10,
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              fontSize: 12.5,
              boxShadow: '0 4px 16px rgb(0 0 0 / 0.06)',
            }}
            labelFormatter={(m) => (typeof m === 'string' ? monthLabel(m) : m)}
            formatter={(v, name) => [inr(Number(v)), String(name)]}
          />
          <Bar dataKey="income" name="Income" fill="#d9e3df" radius={[3, 3, 0, 0]} />
          <Bar dataKey="expenditure" name="Spent" radius={[3, 3, 0, 0]}>
            {data.map((d) => (
              // The outlier month gets its own colour rather than being hidden.
              <Cell key={d.month} fill={d.isOutlierMonth ? 'var(--up)' : 'var(--accent)'} />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="surplus"
            name="Surplus"
            stroke="var(--warn)"
            strokeWidth={2}
            dot={{ r: 2.5, fill: 'var(--warn)', strokeWidth: 0 }}
            activeDot={{ r: 4 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A 12-point sparkline. This is where discretionary creep becomes visually obvious. */
export function Sparkline({ data, tone }: { data: { month: string; value: number }[]; tone: 'up' | 'flat' }) {
  return (
    <div className="h-9 w-[132px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <Tooltip
            cursor={false}
            contentStyle={{
              borderRadius: 8,
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              fontSize: 12,
              padding: '4px 8px',
            }}
            labelFormatter={(m) => (typeof m === 'string' ? monthLabel(m) : m)}
            formatter={(v) => [inr(Number(v)), 'Spent']}
          />
          <Bar
            dataKey="value"
            fill={tone === 'up' ? 'var(--up)' : 'var(--line-strong)'}
            radius={[1.5, 1.5, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
