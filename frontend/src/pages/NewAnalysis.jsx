import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  UploadSimple,
  Clipboard,
  Database,
  Lightning,
  ShieldCheck,
  ArrowRight,
  FileCsv,
  Columns,
} from "@phosphor-icons/react";
import {
  analyzeDatabricks,
  analyzeSql,
  analyzeText,
  analyzeUpload,
} from "@/lib/api";
import DatabricksConnectionPicker from "@/components/DatabricksConnectionPicker";

const SAMPLE_CSV = `order_id,phone,email,zip
ORD-001,415-555-0132,jane.doe@acme.io,94107
ORD-002,415-555-0987,mark.p@acme.io,94108
ORD-003,415-555-1122,eli.k@acme.io,94103
ORD-004,415-555-2233,samir@acme.io,94110
ORD-005,415-555-9012,anita.r@acme.io,94112`;

const inputCls =
  "w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2";

// Parse the header row of pasted/uploaded CSV to offer column checkboxes.
function parseHeader(text) {
  const line = (text || "").split(/\r?\n/).find((l) => l.trim()) || "";
  if (!line) return [];
  const counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  for (const ch of line) if (ch in counts) counts[ch]++;
  let sep = ",";
  let max = -1;
  for (const [k, v] of Object.entries(counts)) if (v > max) { max = v; sep = k; }
  return line.split(sep).map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean);
}

export default function NewAnalysis() {
  const nav = useNavigate();
  const [mode, setMode] = useState("upload");
  const [file, setFile] = useState(null);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [name, setName] = useState("Pasted data");
  const [enrich, setEnrich] = useState(true);
  const [busy, setBusy] = useState(false);

  // Column profiling selection
  const [availableCols, setAvailableCols] = useState([]);
  const [selectedCols, setSelectedCols] = useState([]); // empty => all
  const [colText, setColText] = useState(""); // for sql (comma-separated fallback)
  const [colOpen, setColOpen] = useState(false);

  // SQL fields
  const [sqlName, setSqlName] = useState("SQL query");
  const [connStr, setConnStr] = useState("postgresql+psycopg2://user:pass@host:5432/db");
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM customers LIMIT 1000");

  // Databricks fields
  const [dbxName, setDbxName] = useState("Databricks query");
  const [dbxQuery, setDbxQuery] = useState("SELECT * FROM samples.nyctaxi.trips LIMIT 1000");
  const [dbxResolver, setDbxResolver] = useState({ connectionId: null });

  const headerFromText = useMemo(() => parseHeader(csvText), [csvText]);

  const refreshUploadHeader = (f) => {
    setFile(f);
    setSelectedCols([]);
    if (!f) { setAvailableCols([]); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const slice = String(reader.result || "").slice(0, 8000);
      setAvailableCols(parseHeader(slice));
    };
    reader.readAsText(f.slice(0, 8000));
  };

  const activeCols = mode === "paste" ? headerFromText : availableCols;

  const toggleCol = (c) => {
    setSelectedCols((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  };

  // Resolve the columns array to send (null => all).
  const resolveColumns = () => {
    if (mode === "sql") {
      const parsed = colText.split(",").map((s) => s.trim()).filter(Boolean);
      return parsed.length ? parsed : null;
    }
    // paste / upload / databricks -> chosen from the dropdown (empty = all)
    return selectedCols.length ? selectedCols : null;
  };

  const submit = async () => {
    setBusy(true);
    try {
      const columns = resolveColumns();
      let res;
      if (mode === "upload") {
        if (!file) { toast.error("Please choose a CSV file"); setBusy(false); return; }
        res = await analyzeUpload(file, enrich, columns);
      } else if (mode === "paste") {
        if (!csvText.trim()) { toast.error("Please paste some CSV content"); setBusy(false); return; }
        res = await analyzeText({ name, csvText, enrich, columns });
      } else if (mode === "sql") {
        if (!connStr.trim() || !sqlQuery.trim()) {
          toast.error("Connection string and SELECT query are required"); setBusy(false); return;
        }
        res = await analyzeSql({ name: sqlName, connectionString: connStr, query: sqlQuery, enrich, columns });
      } else if (mode === "databricks") {
        if (!dbxQuery.trim()) { toast.error("A SELECT query is required"); setBusy(false); return; }
        if (!dbxResolver.connectionId && !(dbxResolver.serverHostname && dbxResolver.httpPath && dbxResolver.accessToken)) {
          toast.error("Select a saved connection or enter credentials"); setBusy(false); return;
        }
        res = await analyzeDatabricks({ name: dbxName, query: dbxQuery, enrich, columns, ...dbxResolver });
      }
      toast.success("Pipeline complete");
      nav(`/analysis/${res.id}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || e.message || "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="new-analysis-page">
      <header>
        <div className="overline mb-3">Ingest · Stage 01</div>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tighter leading-none">
          New analysis
        </h1>
        <p className="text-zinc-600 mt-3 max-w-2xl">
          Choose a source and, optionally, the exact columns to profile. The full
          pipeline — profile, tokenize, cluster, regex, privacy-filter, enrich,
          publish — runs in seconds.
        </p>
      </header>

      {/* Source selector */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-0 border border-zinc-950">
        {[
          { key: "upload", label: "Upload CSV", icon: UploadSimple },
          { key: "paste", label: "Paste sample", icon: Clipboard },
          { key: "sql", label: "SQL database", icon: Database },
          { key: "databricks", label: "Databricks", icon: Lightning },
        ].map((s, i) => {
          const Icon = s.icon;
          const selected = mode === s.key;
          return (
            <button
              key={s.key}
              onClick={() => setMode(s.key)}
              data-testid={`source-${s.key}`}
              className={`p-6 text-left border-zinc-950 ${i < 3 ? "md:border-r" : ""} ${
                i < 2 ? "border-b md:border-b-0" : "border-b md:border-b-0"
              } ${selected ? "bg-zinc-950 text-white" : "bg-white hover:bg-zinc-50"} transition-colors`}
            >
              <Icon size={22} weight="bold" />
              <div className="font-display text-lg font-semibold mt-3">{s.label}</div>
              <div className="overline text-[10px] mt-1">Available</div>
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 border border-zinc-950 p-6 space-y-6">
          {mode === "upload" && (
            <div>
              <label className="overline block mb-3">Choose a CSV file</label>
              <label
                htmlFor="csv-file"
                className="block border-2 border-dashed border-zinc-400 hover:border-[#002FA7] p-10 text-center cursor-pointer transition-colors"
                data-testid="upload-dropzone"
              >
                <FileCsv size={36} className="mx-auto text-zinc-500" />
                <div className="font-display text-lg font-semibold mt-3">
                  {file ? file.name : "Click to browse .csv"}
                </div>
                <div className="text-zinc-500 text-sm mt-1">
                  {file ? `${(file.size / 1024).toFixed(1)} KB` : "Values never leave the profiler."}
                </div>
                <input
                  id="csv-file"
                  data-testid="csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => refreshUploadHeader(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          )}

          {mode === "paste" && (
            <div className="space-y-4">
              <div>
                <label className="overline block mb-2">Dataset name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  data-testid="dataset-name-input"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="overline block mb-2">CSV content</label>
                <textarea
                  value={csvText}
                  onChange={(e) => { setCsvText(e.target.value); setSelectedCols([]); }}
                  data-testid="csv-textarea"
                  rows={12}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {mode === "sql" && (
            <div className="space-y-4">
              <div>
                <label className="overline block mb-2">Dataset name</label>
                <input
                  type="text"
                  value={sqlName}
                  onChange={(e) => setSqlName(e.target.value)}
                  data-testid="sql-name-input"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="overline block mb-2">
                  Connection string · Postgres or MySQL SQLAlchemy URL
                </label>
                <input
                  type="text"
                  value={connStr}
                  onChange={(e) => setConnStr(e.target.value)}
                  data-testid="sql-conn-input"
                  className={inputCls}
                  placeholder="postgresql+psycopg2://user:pass@host:5432/db  or  mysql+pymysql://user:pass@host:3306/db"
                />
                <div className="text-[11px] text-zinc-500 mt-1 font-mono">
                  Never stored. Used only for a single one-shot SELECT.
                </div>
              </div>
              <div>
                <label className="overline block mb-2">SELECT query (max 100k rows)</label>
                <textarea
                  value={sqlQuery}
                  onChange={(e) => setSqlQuery(e.target.value)}
                  rows={8}
                  data-testid="sql-query-input"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {mode === "databricks" && (
            <div className="space-y-4" data-testid="databricks-form">
              <div>
                <label className="overline block mb-2">Dataset name</label>
                <input
                  type="text"
                  value={dbxName}
                  onChange={(e) => setDbxName(e.target.value)}
                  data-testid="dbx-name-input"
                  className={inputCls}
                />
              </div>

              <DatabricksConnectionPicker
                prefix="dbx"
                onChange={setDbxResolver}
                onTableSelected={({ query, columns }) => {
                  setDbxQuery(query);
                  setAvailableCols((columns || []).map((c) => c.name));
                  setSelectedCols([]);
                }}
              />

              <div>
                <label className="overline block mb-2">SELECT query (max 100k rows)</label>
                <textarea
                  value={dbxQuery}
                  onChange={(e) => setDbxQuery(e.target.value)}
                  rows={5}
                  data-testid="dbx-query-input"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* Column selection (dropdown) */}
          <div className="border-t border-zinc-200 pt-5" data-testid="column-selector">
            <div className="overline mb-3 flex items-center gap-2">
              <Columns size={14} weight="bold" /> Columns to profile
              <span className="font-mono text-[10px] text-zinc-500 normal-case tracking-normal">
                (leave empty to profile all)
              </span>
            </div>

            {mode === "sql" ? (
              <input
                type="text"
                value={colText}
                onChange={(e) => setColText(e.target.value)}
                placeholder="e.g. customer_id, email, phone  (comma-separated; empty = all)"
                data-testid="col-text-input"
                className={inputCls}
              />
            ) : activeCols.length > 0 ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setColOpen((o) => !o)}
                  data-testid="column-select-trigger"
                  className={`${inputCls} flex items-center justify-between text-left`}
                >
                  <span>
                    {selectedCols.length === 0
                      ? `All columns (${activeCols.length})`
                      : `${selectedCols.length} of ${activeCols.length} selected`}
                  </span>
                  <span className="text-zinc-500">▾</span>
                </button>
                {colOpen && (
                  <div
                    className="absolute z-30 mt-1 w-full max-h-64 overflow-auto border border-zinc-950 bg-white"
                    data-testid="column-select-panel"
                  >
                    <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-200 bg-zinc-50">
                      <button
                        type="button"
                        onClick={() => setSelectedCols([...activeCols])}
                        className="font-mono text-[11px] text-[#002FA7] hover:underline"
                        data-testid="col-select-all"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedCols([])}
                        className="font-mono text-[11px] text-zinc-500 hover:underline"
                        data-testid="col-clear"
                      >
                        Reset (all)
                      </button>
                    </div>
                    {activeCols.map((c) => (
                      <label
                        key={c}
                        className="flex items-center gap-2 px-3 py-2 hover:bg-zinc-50 cursor-pointer border-b border-zinc-100 last:border-b-0"
                        data-testid={`column-option-${c}`}
                      >
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-[#002FA7]"
                          checked={selectedCols.includes(c)}
                          onChange={() => toggleCol(c)}
                        />
                        <span className="font-mono text-xs">{c}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="font-mono text-xs text-zinc-500">
                {mode === "upload"
                  ? "Choose a file to list its columns."
                  : mode === "databricks"
                  ? "Connect and pick a table above to list its columns."
                  : "Paste CSV with a header row to list its columns."}
              </div>
            )}
          </div>
        </div>

        <div className="col-span-12 lg:col-span-4 space-y-4">
          <div className="border border-zinc-950 p-5 bg-zinc-950 text-white">
            <div className="flex items-center gap-2 mb-3">
              <ShieldCheck size={18} weight="fill" className="text-emerald-400" />
              <span className="overline text-emerald-400">Privacy filter</span>
            </div>
            <p className="text-zinc-300 text-sm leading-relaxed">
              Raw values are discarded after tokenization. Only structural
              signatures, regex, and counts continue downstream.
            </p>
          </div>

          <div className="border border-zinc-950 p-5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={enrich}
                onChange={(e) => setEnrich(e.target.checked)}
                data-testid="enrich-toggle"
                className="mt-1 w-4 h-4 accent-[#002FA7]"
              />
              <div>
                <div className="font-semibold">LLM enrichment</div>
                <div className="text-xs text-zinc-500 mt-1">
                  Send metadata (not values) to Groq (llama-3.3-70b) for business
                  descriptions & semantic type guesses.
                </div>
              </div>
            </label>
          </div>

          <button
            className="brutal-btn brutal-btn-primary w-full justify-center"
            disabled={busy}
            onClick={submit}
            data-testid="run-pipeline-btn"
          >
            {busy ? "Running pipeline…" : "Run pipeline"}
            <ArrowRight size={14} weight="bold" />
          </button>
        </div>
      </div>
    </div>
  );
}
