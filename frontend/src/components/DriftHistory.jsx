import { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from "recharts";
import { ChartLineUp } from "@phosphor-icons/react";
import { listExecutions } from "@/lib/api";

const COLORS = [
  "#002FA7",
  "#FF2B2B",
  "#00A86B",
  "#FFB800",
  "#7C3AED",
  "#0EA5E9",
  "#DB2777",
  "#65A30D",
];

export default function DriftHistory({ analysisId, columns }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const data = await listExecutions(analysisId);
        setRows(data);
      } finally {
        setLoading(false);
      }
    })();
  }, [analysisId]);

  const chartData = useMemo(() => {
    return rows.map((r) => {
      const point = {
        ts: new Date(r.created_at).toLocaleString(),
      };
      for (const c of r.columns || []) {
        point[c.column] = Math.round((c.fail_rate || 0) * 1000) / 10; // percent
      }
      return point;
    });
  }, [rows]);

  if (loading) {
    return (
      <div className="border border-zinc-950 p-6 font-mono text-xs text-zinc-500">
        Loading drift history…
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="border border-dashed border-zinc-400 p-6" data-testid="drift-history-empty">
        <div className="overline mb-2 flex items-center gap-2">
          <ChartLineUp size={12} weight="bold" /> Drift history
        </div>
        <p className="font-mono text-xs text-zinc-500">
          No rule executions yet. Run rules against a new CSV to populate the
          drift time-series.
        </p>
      </div>
    );
  }

  return (
    <div className="border border-zinc-950 p-6" data-testid="drift-history">
      <div className="overline mb-4 flex items-center gap-2">
        <ChartLineUp size={12} weight="bold" /> Drift history · {rows.length} run
        {rows.length === 1 ? "" : "s"}
      </div>
      <div className="h-72 border border-zinc-200">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 12, right: 24, left: 0, bottom: 8 }}>
            <CartesianGrid stroke="#e4e4e7" strokeDasharray="3 3" />
            <XAxis
              dataKey="ts"
              tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }}
              unit="%"
              domain={[0, "auto"]}
            />
            <Tooltip
              formatter={(v) => `${v}% fail`}
              contentStyle={{ fontFamily: "JetBrains Mono", fontSize: 12 }}
            />
            <ReferenceLine
              y={10}
              stroke="#FF2B2B"
              strokeDasharray="4 4"
              label={{
                value: "drift threshold 10%",
                fontSize: 10,
                fill: "#FF2B2B",
                position: "insideTopRight",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 11, fontFamily: "JetBrains Mono" }} />
            {(columns || []).map((c, i) => (
              <Line
                key={c}
                type="monotone"
                dataKey={c}
                stroke={COLORS[i % COLORS.length]}
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
        {rows.slice(-3).reverse().map((r) => (
          <div
            key={r.id}
            className="border border-zinc-200 p-3"
            data-testid={`drift-run-${r.id}`}
          >
            <div className="text-zinc-500 uppercase text-[10px] mb-1">
              {new Date(r.created_at).toLocaleString()}
            </div>
            <div className="flex justify-between">
              <span>Checks</span>
              <span className="tabular-nums">{r.total_checks}</span>
            </div>
            <div className="flex justify-between">
              <span>Failures</span>
              <span className="tabular-nums text-[#FF2B2B]">{r.total_failures}</span>
            </div>
            <div className="flex justify-between">
              <span>Pass rate</span>
              <span className="tabular-nums text-emerald-600">
                {(r.overall_pass_rate * 100).toFixed(1)}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
