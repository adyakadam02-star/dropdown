import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  UploadSimple,
  Clipboard,
  Database,
  CloudArrowUp,
  Lightning,
  ShieldCheck,
  ArrowRight,
  FileCsv,
  Plug,
  CheckCircle,
} from "@phosphor-icons/react";
import {
  analyzeDatabricks,
  analyzeSql,
  analyzeText,
  analyzeUpload,
  testDatabricks,
} from "@/lib/api";

const SAMPLE_CSV = `order_id,phone,email,zip
ORD-001,415-555-0132,jane.doe@acme.io,94107
ORD-002,415-555-0987,mark.p@acme.io,94108
ORD-003,415-555-1122,eli.k@acme.io,94103
ORD-004,415-555-2233,samir@acme.io,94110
ORD-005,415-555-9012,anita.r@acme.io,94112
ORD-006,415-555-8877,leo@acme.io,94103
ORD-007,415-555-3421,marta.p@acme.io,94107`;

export default function NewAnalysis() {
  const nav = useNavigate();
  const [mode, setMode] = useState("upload");
  const [file, setFile] = useState(null);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [name, setName] = useState("Pasted data");
  const [enrich, setEnrich] = useState(true);
  const [busy, setBusy] = useState(false);

  // SQL fields
  const [sqlName, setSqlName] = useState("SQL query");
  const [connStr, setConnStr] = useState("postgresql+psycopg2://user:pass@host:5432/db");
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM customers LIMIT 1000");

  // Databricks fields
  const [dbxName, setDbxName] = useState("Databricks query");
  const [dbxHost, setDbxHost] = useState("");
  const [dbxPath, setDbxPath] = useState("");
  const [dbxToken, setDbxToken] = useState("");
  const [dbxCatalog, setDbxCatalog] = useState("");
  const [dbxSchema, setDbxSchema] = useState("");
  const [dbxQuery, setDbxQuery] = useState(
    "SELECT * FROM samples.nyctaxi.trips LIMIT 1000"
  );
  const [dbxTesting, setDbxTesting] = useState(false);
  const [dbxCatalogs, setDbxCatalogs] = useState(null);

  const runDbxTest = async () => {
    if (!dbxHost || !dbxPath || !dbxToken) {
      toast.error("Fill hostname, HTTP path and token first");
      return;
    }
    setDbxTesting(true);
    setDbxCatalogs(null);
    try {
      const res = await testDatabricks({
        serverHostname: dbxHost,
        httpPath: dbxPath,
        accessToken: dbxToken,
      });
      setDbxCatalogs(res.catalogs || []);
      toast.success(`Connected · ${(res.catalogs || []).length} catalogs`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Test failed");
    } finally {
      setDbxTesting(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    try {
      let res;
      if (mode === "upload") {
        if (!file) {
          toast.error("Please choose a CSV file");
          setBusy(false);
          return;
        }
        res = await analyzeUpload(file, enrich);
      } else if (mode === "paste") {
        if (!csvText.trim()) {
          toast.error("Please paste some CSV content");
          setBusy(false);
          return;
        }
        res = await analyzeText({ name, csvText, enrich });
      } else if (mode === "sql") {
        if (!connStr.trim() || !sqlQuery.trim()) {
          toast.error("Connection string and SELECT query are required");
          setBusy(false);
          return;
        }
        res = await analyzeSql({ name: sqlName, connectionString: connStr, query: sqlQuery, enrich });
      } else if (mode === "databricks") {
        if (!dbxHost || !dbxPath || !dbxToken || !dbxQuery.trim()) {
          toast.error("Hostname, HTTP path, token and query are required");
          setBusy(false);
          return;
        }
        res = await analyzeDatabricks({
          name: dbxName,
          serverHostname: dbxHost,
          httpPath: dbxPath,
          accessToken: dbxToken,
          catalog: dbxCatalog,
          schema: dbxSchema,
          query: dbxQuery,
          enrich,
        });
      }
      toast.success("Pipeline complete");
      nav(`/analysis/${res.id}`);
    } catch (e) {
      const msg = e?.response?.data?.detail || e.message || "Failed";
      toast.error(msg);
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
          Choose a source. The full pipeline — profile, tokenize, cluster,
          regex, privacy-filter, enrich, publish — runs in seconds.
        </p>
      </header>

      {/* Source selector */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-0 border border-zinc-950">
        {[
          { key: "upload", label: "Upload CSV", icon: UploadSimple, active: true },
          { key: "paste", label: "Paste sample", icon: Clipboard, active: true },
          { key: "sql", label: "SQL database", icon: Database, active: true },
          { key: "databricks", label: "Databricks", icon: Lightning, active: true },
          { key: "adls", label: "ADLS / Delta", icon: CloudArrowUp, active: false },
        ].map((s, i) => {
          const Icon = s.icon;
          const selected = mode === s.key;
          return (
            <button
              key={s.key}
              onClick={() => s.active && setMode(s.key)}
              disabled={!s.active}
              data-testid={`source-${s.key}`}
              className={`p-6 text-left border-zinc-950 ${
                i < 4 ? "md:border-r" : ""
              } ${i < 3 ? "border-b md:border-b-0" : "border-b md:border-b-0"} ${
                selected
                  ? "bg-zinc-950 text-white"
                  : s.active
                  ? "bg-white hover:bg-zinc-50"
                  : "bg-zinc-100 text-zinc-400 cursor-not-allowed"
              } transition-colors`}
            >
              <Icon size={22} weight="bold" />
              <div className="font-display text-lg font-semibold mt-3">{s.label}</div>
              <div className="overline text-[10px] mt-1">
                {s.active ? "Available" : "Coming soon"}
              </div>
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-8 border border-zinc-950 p-6">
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
                  {file
                    ? `${(file.size / 1024).toFixed(1)} KB`
                    : "Values never leave the profiler."}
                </div>
                <input
                  id="csv-file"
                  data-testid="csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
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
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>
              <div>
                <label className="overline block mb-2">CSV content</label>
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  data-testid="csv-textarea"
                  rows={12}
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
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
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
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
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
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
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>
            </div>
          )}

          {mode === "databricks" && (
            <div className="space-y-4" data-testid="databricks-form">
              <div className="flex items-center gap-2 mb-1">
                <Lightning size={18} weight="fill" className="text-[#FF3621]" />
                <div className="font-display text-lg font-bold tracking-tight">
                  Databricks SQL Warehouse
                </div>
              </div>

              <div>
                <label className="overline block mb-2">Dataset name</label>
                <input
                  type="text"
                  value={dbxName}
                  onChange={(e) => setDbxName(e.target.value)}
                  data-testid="dbx-name-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="overline block mb-2">Server hostname</label>
                  <input
                    type="text"
                    value={dbxHost}
                    onChange={(e) => setDbxHost(e.target.value)}
                    placeholder="adb-XXXX.azuredatabricks.net"
                    data-testid="dbx-host-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
                <div>
                  <label className="overline block mb-2">HTTP path</label>
                  <input
                    type="text"
                    value={dbxPath}
                    onChange={(e) => setDbxPath(e.target.value)}
                    placeholder="sql/protocolv1/o/.../..."
                    data-testid="dbx-path-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
              </div>

              <div>
                <label className="overline block mb-2">
                  Personal access token (dapi...)
                </label>
                <input
                  type="password"
                  value={dbxToken}
                  onChange={(e) => setDbxToken(e.target.value)}
                  placeholder="dapi••••••••••••••••••••••••"
                  autoComplete="off"
                  data-testid="dbx-token-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
                <div className="text-[11px] text-zinc-500 mt-1 font-mono">
                  Held in memory only for one query. Never persisted with the analysis.
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="overline block mb-2">Catalog (optional)</label>
                  <input
                    type="text"
                    value={dbxCatalog}
                    onChange={(e) => setDbxCatalog(e.target.value)}
                    placeholder="samples"
                    data-testid="dbx-catalog-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
                <div>
                  <label className="overline block mb-2">Schema (optional)</label>
                  <input
                    type="text"
                    value={dbxSchema}
                    onChange={(e) => setDbxSchema(e.target.value)}
                    placeholder="nyctaxi"
                    data-testid="dbx-schema-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
              </div>

              <div>
                <label className="overline block mb-2">
                  SELECT query (max 100k rows)
                </label>
                <textarea
                  value={dbxQuery}
                  onChange={(e) => setDbxQuery(e.target.value)}
                  rows={6}
                  data-testid="dbx-query-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="brutal-btn"
                  onClick={runDbxTest}
                  disabled={dbxTesting}
                  data-testid="dbx-test-btn"
                >
                  <Plug size={14} weight="bold" />
                  {dbxTesting ? "Testing… (may cold-start)" : "Test connection"}
                </button>
                {dbxCatalogs && (
                  <span
                    className="inline-flex items-center gap-2 font-mono text-xs text-emerald-700 border border-emerald-600 px-3 py-1 bg-emerald-50"
                    data-testid="dbx-catalogs-badge"
                  >
                    <CheckCircle size={14} weight="fill" />
                    {dbxCatalogs.length} catalogs · {dbxCatalogs.slice(0, 4).join(", ")}
                    {dbxCatalogs.length > 4 ? "…" : ""}
                  </span>
                )}
              </div>
            </div>
          )}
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
                  Send metadata (not values) to Claude Sonnet 4.6 for business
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
