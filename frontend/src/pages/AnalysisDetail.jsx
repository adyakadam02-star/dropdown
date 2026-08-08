import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ShieldCheck,
  Copy,
  ArrowRight,
  Sparkle,
  ArrowLeft,
  ChartBar,
  ListChecks,
  Warning,
  DownloadSimple,
  CaretDown,
} from "@phosphor-icons/react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { exportUrl, getAnalysis } from "@/lib/api";
import RuleEditor from "@/components/RuleEditor";
import DriftHistory from "@/components/DriftHistory";

function TokenChips({ sig }) {
  return (
    <div className="whitespace-normal break-words leading-7">
      {[...sig].map((ch, i) => {
        let cls = "token-chip";
        if (ch === "A") cls += " token-A";
        else if (ch === "a") cls += " token-a";
        else if (ch === "9") cls += " token-9";
        else if (ch === "_") cls += " token-space";
        else cls += " token-sym";
        return (
          <span key={i} className={cls}>
            {ch === "_" ? "␣" : ch}
          </span>
        );
      })}
    </div>
  );
}

function CopyButton({ text, testId }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          toast.success("Copied to clipboard");
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Clipboard blocked by browser");
        }
      }}
      className="brutal-btn text-xs"
      data-testid={testId}
    >
      <Copy size={12} weight="bold" />
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function ColumnPanel({ col, analysisId, onRulesSaved }) {
  const p = col.profile || {};
  const dom = p.dominant_patterns || [];
  const chartData = dom.map((d) => ({
    name: d.compressed,
    share: Math.round((d.share || 0) * 100),
  }));

  return (
    <section
      className="border border-zinc-950 mb-6"
      data-testid={`column-panel-${col.name}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 p-5 border-b border-zinc-950 bg-zinc-50">
        <div>
          <div className="overline mb-1">Column</div>
          <div className="font-display text-2xl font-bold tracking-tight">
            {col.name}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] px-2 py-1 border border-zinc-950 bg-white">
            dtype: {col.inferred_dtype}
          </span>
          {col.enrichment?.semantic_type && (
            <span className="font-mono text-[11px] px-2 py-1 border border-[#002FA7] bg-[#002FA7] text-white">
              {col.enrichment.semantic_type}
            </span>
          )}
        </div>
      </header>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-6 border-b border-zinc-950">
        {[
          { label: "Rows", value: p.total_rows ?? 0 },
          { label: "Nulls", value: `${((p.null_pct || 0) * 100).toFixed(1)}%` },
          { label: "Unique", value: p.unique_count ?? 0 },
          { label: "Distinct sigs", value: p.distinct_signatures ?? 0 },
          {
            label: "Coverage",
            value: `${((p.coverage || 0) * 100).toFixed(1)}%`,
            highlight: true,
          },
          {
            label: "Confidence",
            value: `${((p.confidence || 0) * 100).toFixed(1)}%`,
            highlight: true,
          },
        ].map((s, i) => (
          <div
            key={s.label}
            className={`p-4 border-zinc-200 ${
              i < 5 ? "border-r" : ""
            } ${i < 4 ? "border-b md:border-b-0" : ""}`}
          >
            <div className="overline text-[10px] mb-2">{s.label}</div>
            <div
              className={`font-display text-xl font-bold tabular-nums ${
                s.highlight ? "text-[#002FA7]" : ""
              }`}
            >
              {s.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12">
        {/* Signatures & clusters */}
        <div className="col-span-12 lg:col-span-7 p-5 lg:border-r border-zinc-950">
          <div className="overline mb-3">Tokenization · Dominant patterns</div>
          {dom.length === 0 ? (
            <div className="font-mono text-sm text-zinc-500">
              No dominant patterns detected.
            </div>
          ) : (
            <ul className="space-y-4">
              {dom.map((d, idx) => (
                <li key={idx} className="border border-zinc-300 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="overline text-[10px]">
                      Pattern {idx + 1} ·{" "}
                      <span className="text-[#002FA7]">
                        {(d.share * 100).toFixed(1)}%
                      </span>{" "}
                      · {d.count} rows
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500">
                      compressed: <span className="text-zinc-950">{d.compressed}</span>
                    </div>
                  </div>
                  <TokenChips sig={d.signature} />
                </li>
              ))}
            </ul>
          )}

          {(p.minority_patterns || []).length > 0 && (
            <div className="mt-6">
              <div className="overline mb-2 flex items-center gap-2">
                <Warning size={12} weight="bold" /> Minority patterns
              </div>
              <div className="border border-dashed border-zinc-400 p-3 font-mono text-xs space-y-1 max-h-40 overflow-auto">
                {p.minority_patterns.map((m, i) => (
                  <div key={i} className="flex justify-between gap-4">
                    <span className="truncate">{m.compressed}</span>
                    <span className="text-zinc-500 tabular-nums">
                      {m.count} · {(m.share * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
                {p.minority_total > p.minority_patterns.length && (
                  <div className="text-zinc-500 pt-1">
                    +{p.minority_total - p.minority_patterns.length} more…
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chart + Regex + LLM */}
        <div className="col-span-12 lg:col-span-5 p-5 space-y-5 border-t lg:border-t-0 border-zinc-950">
          <div>
            <div className="overline mb-2 flex items-center gap-2">
              <ChartBar size={12} weight="bold" /> Cluster distribution
            </div>
            <div className="h-40 border border-zinc-200 p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid stroke="#e4e4e7" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }}
                    interval={0}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }}
                    unit="%"
                  />
                  <Tooltip cursor={{ fill: "#f4f4f5" }} />
                  <Bar dataKey="share" fill="#002FA7" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="overline">Generated regex</div>
              <CopyButton
                text={p.combined_regex || ""}
                testId={`copy-regex-${col.name}`}
              />
            </div>
            <pre
              className="terminal-block"
              data-testid={`regex-${col.name}`}
            >
              {p.combined_regex || "^$"}
            </pre>
          </div>

          <div>
            <div className="overline mb-2 flex items-center gap-2">
              <Sparkle size={12} weight="bold" /> LLM enrichment
              <span className="font-mono text-[10px] text-zinc-500">
                (metadata only)
              </span>
            </div>

            {/* Exact metadata payload sent to the LLM */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-2">
                <div className="overline text-[10px]">Metadata sent to LLM</div>
                <CopyButton
                  text={JSON.stringify(col.llm_payload || {}, null, 2)}
                  testId={`copy-llm-payload-${col.name}`}
                />
              </div>
              <pre
                className="terminal-block max-h-64 overflow-auto text-[11px]"
                data-testid={`llm-payload-${col.name}`}
              >
                {JSON.stringify(col.llm_payload || {}, null, 2)}
              </pre>
              <div className="font-mono text-[10px] text-zinc-500 mt-1">
                This exact JSON is the LLM input. No raw values are ever included.
              </div>
            </div>

            {col.enrichment ? (
              <div
                className="border border-zinc-300 p-4 space-y-3 text-sm bg-zinc-50"
                data-testid={`enrichment-${col.name}`}
              >
                <div>
                  <div className="overline text-[10px] mb-1">
                    Business description
                  </div>
                  <p className="text-zinc-800">
                    {col.enrichment.business_description}
                  </p>
                </div>
                {col.enrichment.pattern_explanation && (
                  <div>
                    <div className="overline text-[10px] mb-1">
                      Pattern explanation
                    </div>
                    <p className="text-zinc-700">
                      {col.enrichment.pattern_explanation}
                    </p>
                  </div>
                )}
                {col.enrichment.quality_notes && (
                  <div>
                    <div className="overline text-[10px] mb-1">
                      Quality notes
                    </div>
                    <p className="text-zinc-700">
                      {col.enrichment.quality_notes}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="font-mono text-xs text-zinc-500">
                Enrichment skipped for this run.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DQ rules */}
      <div className="p-5 border-t border-zinc-950 bg-zinc-50">
        <div className="overline mb-3 flex items-center gap-2">
          <ListChecks size={12} weight="bold" /> Published DQ rules
        </div>
        <RuleEditor
          analysisId={analysisId}
          column={col.name}
          initialRules={col.dq_rules || []}
          onSaved={(rules) => onRulesSaved?.(col.name, rules)}
        />
      </div>
    </section>
  );
}

export default function AnalysisDetail() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const d = await getAnalysis(id);
        setDoc(d);
      } catch (e) {
        toast.error("Failed to load analysis");
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const totalRules = useMemo(() => {
    if (!doc) return 0;
    return (doc.result?.columns || []).reduce(
      (a, c) => a + (c.dq_rules?.filter((r) => r.enabled !== false).length || 0),
      0
    );
  }, [doc]);

  const columnNames = useMemo(
    () => (doc?.result?.columns || []).map((c) => c.name),
    [doc]
  );

  const onRulesSaved = (colName, rules) => {
    setDoc((prev) => {
      if (!prev) return prev;
      const next = { ...prev, result: { ...prev.result } };
      next.result.columns = next.result.columns.map((c) =>
        c.name === colName ? { ...c, dq_rules: rules } : c
      );
      return next;
    });
  };

  if (loading)
    return (
      <div
        className="border border-zinc-950 p-12 text-center font-mono text-sm text-zinc-500"
        data-testid="analysis-loading"
      >
        Loading pipeline output…
      </div>
    );

  if (!doc)
    return (
      <div className="border border-zinc-950 p-12 text-center">
        <div className="overline mb-3">Not found</div>
        <Link to="/" className="brutal-btn">
          <ArrowLeft size={14} weight="bold" /> Back to dashboard
        </Link>
      </div>
    );

  const r = doc.result;

  return (
    <div className="space-y-8" data-testid="analysis-detail-page">
      <div>
        <Link
          to="/"
          className="overline inline-flex items-center gap-2 text-zinc-500 hover:text-zinc-950"
          data-testid="back-link"
        >
          <ArrowLeft size={12} weight="bold" /> Dashboard
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="overline mb-2">Analysis</div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tighter">
              {doc.name}
            </h1>
            <p className="font-mono text-xs text-zinc-500 mt-2">
              {new Date(doc.created_at).toLocaleString()} · id {doc.id}
            </p>
          </div>
          <div className="flex items-center gap-2 relative">
            <div className="relative">
              <button
                className="brutal-btn"
                onClick={() => setExportOpen((o) => !o)}
                data-testid="export-toggle"
              >
                <DownloadSimple size={14} weight="bold" />
                Export rules
                <CaretDown size={12} weight="bold" />
              </button>
              {exportOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-64 border border-zinc-950 bg-white z-30"
                  data-testid="export-menu"
                >
                  {[
                    { fmt: "json", label: "Plain JSON", ext: ".json" },
                    { fmt: "great_expectations", label: "Great Expectations", ext: ".ge.json" },
                    { fmt: "dbt", label: "dbt schema.yml", ext: ".yml" },
                  ].map((o) => (
                    <a
                      key={o.fmt}
                      href={exportUrl(doc.id, o.fmt)}
                      className="flex items-center justify-between px-4 py-3 hover:bg-zinc-100 border-b border-zinc-200 last:border-b-0"
                      data-testid={`export-${o.fmt}`}
                      onClick={() => setExportOpen(false)}
                    >
                      <span className="font-semibold text-sm">{o.label}</span>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {o.ext}
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </div>
            <Link
              to={`/analysis/${doc.id}/execute`}
              className="brutal-btn brutal-btn-primary"
              data-testid="execute-rules-btn"
            >
              Execute rules on new data
              <ArrowRight size={14} weight="bold" />
            </Link>
          </div>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 border border-zinc-950">
        {[
          { label: "Rows", value: r.row_count },
          { label: "Columns", value: r.column_count },
          { label: "Profiled", value: r.columns_analyzed, highlight: true },
          { label: "DQ Rules", value: totalRules, highlight: true },
          {
            label: "Privacy",
            value: "ACTIVE",
            mono: true,
            green: true,
          },
        ].map((s, i) => (
          <div
            key={s.label}
            className={`p-5 border-zinc-950 ${
              i < 4 ? "md:border-r" : ""
            } ${i < 3 ? "border-b md:border-b-0" : ""}`}
          >
            <div className="overline text-[10px] mb-2">{s.label}</div>
            <div
              className={`${
                s.mono
                  ? "font-mono text-sm"
                  : "font-display text-3xl font-bold tabular-nums"
              } ${s.highlight ? "text-[#002FA7]" : ""} ${
                s.green ? "text-emerald-600" : ""
              }`}
            >
              {s.value}
            </div>
          </div>
        ))}
      </div>

      {/* Privacy banner */}
      <div className="border border-emerald-600 bg-emerald-50 p-4 flex items-center gap-3">
        <ShieldCheck size={20} weight="fill" className="text-emerald-600" />
        <div>
          <div className="font-semibold text-emerald-900">
            Privacy Filter Active
          </div>
          <div className="text-emerald-800 text-sm">
            {r.privacy_filter?.note}
          </div>
        </div>
      </div>

      {/* Drift history */}
      <DriftHistory analysisId={doc.id} columns={columnNames} />

      {/* Column panels */}
      {(r.columns || []).map((c) => (
        <ColumnPanel
          key={c.name}
          col={c}
          analysisId={doc.id}
          onRulesSaved={onRulesSaved}
        />
      ))}
    </div>
  );
}
