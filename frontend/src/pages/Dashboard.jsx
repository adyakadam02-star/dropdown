import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Database,
  ShieldCheck,
  Sparkle,
  Trash,
  ClockCounterClockwise,
  Cpu,
} from "@phosphor-icons/react";
import { deleteAnalysis, listAnalyses } from "@/lib/api";

const stages = [
  { key: "profiler", label: "Profiler" },
  { key: "tokenizer", label: "Tokenizer" },
  { key: "signature", label: "Signature" },
  { key: "cluster", label: "Clusterer" },
  { key: "regex", label: "Regex" },
  { key: "stats", label: "Statistics" },
  { key: "privacy", label: "Privacy Filter" },
  { key: "llm", label: "LLM Enrichment" },
  { key: "dq", label: "DQ Publisher" },
  { key: "exec", label: "Execution" },
];

export default function Dashboard() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await listAnalyses();
      setItems(data);
    } catch (e) {
      toast.error("Failed to load analyses");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (id) => {
    try {
      await deleteAnalysis(id);
      toast.success("Analysis deleted");
      load();
    } catch (e) {
      toast.error("Delete failed");
    }
  };

  return (
    <div data-testid="dashboard-page" className="space-y-12">
      {/* Hero */}
      <section className="grid grid-cols-12 gap-0 border border-zinc-950">
        <div className="col-span-12 lg:col-span-8 p-8 lg:p-12 border-b lg:border-b-0 lg:border-r border-zinc-950 grid-backdrop">
          <div className="overline mb-6">v1 · Privacy-First DQ Engine</div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tighter leading-[0.95] text-zinc-950">
            See the <span className="text-[#002FA7]">shape</span> of your data.
            <br />
            Never expose the <span className="line-through decoration-[#FF2B2B] decoration-4">values</span>.
          </h1>
          <p className="mt-6 max-w-2xl text-zinc-600 leading-relaxed">
            Upload a CSV. We tokenize characters, generate structural
            signatures, cluster dominant patterns, publish DQ rules, and enrich
            metadata with an LLM — <strong>without ever sending your raw
            values downstream.</strong>
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/new"
              className="brutal-btn brutal-btn-primary"
              data-testid="hero-start-btn"
            >
              Start a new analysis
              <ArrowUpRight size={14} weight="bold" />
            </Link>
            <a
              href="#analyses"
              className="brutal-btn"
              data-testid="hero-history-btn"
            >
              <ClockCounterClockwise size={14} weight="bold" />
              View history
            </a>
          </div>
        </div>
        <div className="col-span-12 lg:col-span-4 p-8 lg:p-10 bg-zinc-950 text-white flex flex-col justify-between">
          <div>
            <div className="overline text-zinc-400 mb-4">Pipeline</div>
            <ol className="space-y-1.5 font-mono text-xs">
              {stages.map((s, i) => (
                <li key={s.key} className="flex items-center gap-3">
                  <span className="text-zinc-500 tabular-nums w-6">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={
                      s.key === "privacy"
                        ? "text-emerald-400"
                        : s.key === "llm"
                        ? "text-blue-300"
                        : "text-zinc-100"
                    }
                  >
                    {s.label}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div className="mt-8 pt-6 border-t border-zinc-800">
            <div className="flex items-center gap-2 text-emerald-400 mb-2">
              <ShieldCheck size={16} weight="fill" />
              <span className="font-mono text-xs uppercase tracking-widest">
                Privacy filter always on
              </span>
            </div>
            <p className="text-zinc-400 text-xs leading-relaxed">
              Column values never leave the profiler. LLM enrichment sees only
              signatures, regex, and counts.
            </p>
          </div>
        </div>
      </section>

      {/* Stats row */}
      <section className="grid grid-cols-12 gap-0 border-y border-zinc-950">
        {[
          { label: "Analyses", value: items.length, icon: Database },
          {
            label: "Columns Profiled",
            value: items.reduce((a, b) => a + (b.columns_analyzed || 0), 0),
            icon: Cpu,
          },
          {
            label: "Privacy Mode",
            value: "METADATA-ONLY",
            icon: ShieldCheck,
            mono: true,
          },
          { label: "LLM", value: "Groq · llama-3.3-70b", icon: Sparkle, mono: true },
        ].map((s, i) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className={`col-span-6 lg:col-span-3 p-6 border-zinc-950 ${
                i < 3 ? "border-r" : ""
              } ${i < 2 ? "border-b lg:border-b-0" : "border-b lg:border-b-0"}`}
              data-testid={`stat-${s.label.toLowerCase().replace(/\s+/g, "-")}`}
            >
              <div className="flex items-center justify-between mb-3">
                <Icon size={20} weight="bold" />
                <span className="overline text-[10px]">{s.label}</span>
              </div>
              <div
                className={`${
                  s.mono ? "font-mono text-sm" : "font-display text-3xl font-bold tabular-nums"
                }`}
              >
                {s.value}
              </div>
            </div>
          );
        })}
      </section>

      {/* Analyses list */}
      <section id="analyses">
        <div className="flex items-baseline justify-between mb-6">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            Recent Analyses
          </h2>
          <div className="overline">Persisted · Metadata only</div>
        </div>

        {loading ? (
          <div
            className="border border-zinc-950 p-12 text-center font-mono text-sm text-zinc-500"
            data-testid="analyses-loading"
          >
            Loading…
          </div>
        ) : items.length === 0 ? (
          <div
            className="border border-zinc-950 p-12 text-center"
            data-testid="analyses-empty"
          >
            <div className="overline mb-3">No analyses yet</div>
            <p className="text-zinc-600 mb-6">
              Run the pipeline on your first CSV to see the pattern recognition
              results here.
            </p>
            <Link
              to="/new"
              className="brutal-btn brutal-btn-primary"
              data-testid="empty-start-btn"
            >
              Start a new analysis
              <ArrowUpRight size={14} weight="bold" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((a) => (
              <div
                key={a.id}
                className="brutal-card brutal-card-hover p-5 group"
                data-testid={`analysis-card-${a.id}`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="min-w-0">
                    <div className="overline mb-1">Dataset</div>
                    <div className="font-display font-bold text-lg tracking-tight truncate">
                      {a.name}
                    </div>
                  </div>
                  <button
                    className="p-2 border border-zinc-300 hover:border-[#FF2B2B] hover:text-[#FF2B2B] transition-colors"
                    onClick={() => remove(a.id)}
                    aria-label="Delete"
                    data-testid={`analysis-delete-${a.id}`}
                  >
                    <Trash size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-3 mb-4 font-mono text-xs">
                  <div>
                    <div className="text-zinc-500 uppercase text-[10px]">Rows</div>
                    <div className="text-base font-semibold tabular-nums">
                      {a.row_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 uppercase text-[10px]">Cols</div>
                    <div className="text-base font-semibold tabular-nums">
                      {a.column_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-zinc-500 uppercase text-[10px]">
                      Profiled
                    </div>
                    <div className="text-base font-semibold tabular-nums text-[#002FA7]">
                      {a.columns_analyzed}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-dashed border-zinc-300">
                  <div className="font-mono text-[11px] text-zinc-500">
                    {new Date(a.created_at).toLocaleString()}
                  </div>
                  <Link
                    to={`/analysis/${a.id}`}
                    className="text-[#002FA7] font-semibold text-sm inline-flex items-center gap-1 hover:underline"
                    data-testid={`analysis-open-${a.id}`}
                  >
                    Open <ArrowUpRight size={12} weight="bold" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
