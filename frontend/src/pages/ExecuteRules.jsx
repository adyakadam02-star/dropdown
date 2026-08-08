import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  Play,
  Warning,
  CheckCircle,
  TrendUp,
  UploadSimple,
  Clipboard,
  Database,
  Lightning,
  FileCsv,
  Plug,
} from "@phosphor-icons/react";
import {
  executeRules,
  executeRulesUpload,
  executeRulesSql,
  executeRulesDatabricks,
  testDatabricks,
} from "@/lib/api";

const SAMPLE = `order_id,phone,email,zip
ORD-1001,415-555-4444,new.user@acme.io,94103
ORD-BAD,abc-def-ghij,bad@,ZZZZZ
ORD-1003,415-555-1010,ok@acme.io,94111`;

export default function ExecuteRules() {
  const { id } = useParams();
  const [mode, setMode] = useState("paste");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // paste
  const [csv, setCsv] = useState(SAMPLE);
  // upload
  const [file, setFile] = useState(null);
  // sql
  const [connStr, setConnStr] = useState("postgresql+psycopg2://user:pass@host:5432/db");
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM customers LIMIT 1000");
  // databricks
  const [dbxHost, setDbxHost] = useState("");
  const [dbxPath, setDbxPath] = useState("");
  const [dbxToken, setDbxToken] = useState("");
  const [dbxCatalog, setDbxCatalog] = useState("");
  const [dbxSchema, setDbxSchema] = useState("");
  const [dbxQuery, setDbxQuery] = useState("SELECT * FROM samples.nyctaxi.trips LIMIT 1000");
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

  const finish = (r) => {
    setResult(r.execution);
    const drifted = (r.execution?.columns || []).filter((c) => c.drift_detected);
    if (drifted.length > 0) {
      toast.warning(`Drift check done · drift detected in ${drifted.length} column(s)`);
    } else {
      toast.success("Drift check done · no drift");
    }
  };

  const run = async () => {
    setBusy(true);
    try {
      let r;
      if (mode === "paste") {
        if (!csv.trim()) {
          toast.error("Paste some CSV content");
          setBusy(false);
          return;
        }
        r = await executeRules(id, csv);
      } else if (mode === "upload") {
        if (!file) {
          toast.error("Choose a CSV file");
          setBusy(false);
          return;
        }
        r = await executeRulesUpload(id, file);
      } else if (mode === "sql") {
        if (!connStr.trim() || !sqlQuery.trim()) {
          toast.error("Connection string and SELECT query are required");
          setBusy(false);
          return;
        }
        r = await executeRulesSql(id, { connectionString: connStr, query: sqlQuery });
      } else if (mode === "databricks") {
        if (!dbxHost || !dbxPath || !dbxToken || !dbxQuery.trim()) {
          toast.error("Hostname, HTTP path, token and query are required");
          setBusy(false);
          return;
        }
        r = await executeRulesDatabricks(id, {
          serverHostname: dbxHost,
          httpPath: dbxPath,
          accessToken: dbxToken,
          catalog: dbxCatalog,
          schema: dbxSchema,
          query: dbxQuery,
        });
      }
      finish(r);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Execution failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="execute-rules-page">
      <div>
        <Link
          to={`/analysis/${id}`}
          className="overline inline-flex items-center gap-2 text-zinc-500 hover:text-zinc-950"
          data-testid="back-analysis-link"
        >
          <ArrowLeft size={12} weight="bold" /> Analysis
        </Link>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tighter mt-3">
          Execute rules · Drift check
        </h1>
        <p className="text-zinc-600 mt-3 max-w-2xl">
          Provide a fresh sample of the same schema — upload a CSV, paste it, or
          pull it from SQL or Databricks. We apply the published DQ rules and flag
          columns whose failure rate exceeds 10% as drift.
        </p>
      </div>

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
              data-testid={`exec-source-${s.key}`}
              className={`p-5 text-left border-zinc-950 ${i < 3 ? "md:border-r" : ""} ${
                i < 2 ? "border-b md:border-b-0" : "border-b md:border-b-0"
              } ${selected ? "bg-zinc-950 text-white" : "bg-white hover:bg-zinc-50"} transition-colors`}
            >
              <Icon size={20} weight="bold" />
              <div className="font-display text-base font-semibold mt-2">{s.label}</div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-7 space-y-3">
          {mode === "paste" && (
            <>
              <label className="overline block">New CSV sample</label>
              <textarea
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                rows={14}
                className="w-full border border-zinc-950 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                data-testid="execute-csv-textarea"
              />
            </>
          )}

          {mode === "upload" && (
            <div>
              <label className="overline block mb-3">Choose a CSV file</label>
              <label
                htmlFor="exec-csv-file"
                className="block border-2 border-dashed border-zinc-400 hover:border-[#002FA7] p-10 text-center cursor-pointer transition-colors"
                data-testid="exec-upload-dropzone"
              >
                <FileCsv size={36} className="mx-auto text-zinc-500" />
                <div className="font-display text-lg font-semibold mt-3">
                  {file ? file.name : "Click to browse .csv"}
                </div>
                <div className="text-zinc-500 text-sm mt-1">
                  {file ? `${(file.size / 1024).toFixed(1)} KB` : "Values never leave the profiler."}
                </div>
                <input
                  id="exec-csv-file"
                  data-testid="exec-csv-file-input"
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          )}

          {mode === "sql" && (
            <div className="space-y-4">
              <div>
                <label className="overline block mb-2">
                  Connection string · Postgres or MySQL SQLAlchemy URL
                </label>
                <input
                  type="text"
                  value={connStr}
                  onChange={(e) => setConnStr(e.target.value)}
                  data-testid="exec-sql-conn-input"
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
                  data-testid="exec-sql-query-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>
            </div>
          )}

          {mode === "databricks" && (
            <div className="space-y-4" data-testid="exec-databricks-form">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="overline block mb-2">Server hostname</label>
                  <input
                    type="text"
                    value={dbxHost}
                    onChange={(e) => setDbxHost(e.target.value)}
                    placeholder="adb-XXXX.azuredatabricks.net"
                    data-testid="exec-dbx-host-input"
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
                    data-testid="exec-dbx-path-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
              </div>
              <div>
                <label className="overline block mb-2">Personal access token (dapi...)</label>
                <input
                  type="password"
                  value={dbxToken}
                  onChange={(e) => setDbxToken(e.target.value)}
                  placeholder="dapi••••••••••••••••••••••••"
                  autoComplete="off"
                  data-testid="exec-dbx-token-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="overline block mb-2">Catalog (optional)</label>
                  <input
                    type="text"
                    value={dbxCatalog}
                    onChange={(e) => setDbxCatalog(e.target.value)}
                    placeholder="samples"
                    data-testid="exec-dbx-catalog-input"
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
                    data-testid="exec-dbx-schema-input"
                    className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                  />
                </div>
              </div>
              <div>
                <label className="overline block mb-2">SELECT query (max 100k rows)</label>
                <textarea
                  value={dbxQuery}
                  onChange={(e) => setDbxQuery(e.target.value)}
                  rows={6}
                  data-testid="exec-dbx-query-input"
                  className="w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2"
                />
              </div>
              <button
                type="button"
                className="brutal-btn"
                onClick={runDbxTest}
                disabled={dbxTesting}
                data-testid="exec-dbx-test-btn"
              >
                <Plug size={14} weight="bold" />
                {dbxTesting ? "Testing… (may cold-start)" : "Test connection"}
              </button>
              {dbxCatalogs && (
                <span className="ml-3 inline-flex items-center gap-2 font-mono text-xs text-emerald-700 border border-emerald-600 px-3 py-1 bg-emerald-50">
                  <CheckCircle size={14} weight="fill" />
                  {dbxCatalogs.length} catalogs
                </span>
              )}
            </div>
          )}

          <button
            className="brutal-btn brutal-btn-primary"
            disabled={busy}
            onClick={run}
            data-testid="execute-run-btn"
          >
            <Play size={14} weight="bold" />
            {busy ? "Running…" : "Run rule execution"}
          </button>
        </div>

        <div className="col-span-12 lg:col-span-5">
          {result ? (
            <div className="space-y-4" data-testid="execution-result">
              <div className="grid grid-cols-3 border border-zinc-950">
                <div className="p-4 border-r border-zinc-950">
                  <div className="overline text-[10px] mb-1">Checks</div>
                  <div className="font-display text-2xl font-bold tabular-nums">
                    {result.total_checks}
                  </div>
                </div>
                <div className="p-4 border-r border-zinc-950">
                  <div className="overline text-[10px] mb-1">Failures</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-[#FF2B2B]">
                    {result.total_failures}
                  </div>
                </div>
                <div className="p-4">
                  <div className="overline text-[10px] mb-1">Pass rate</div>
                  <div className="font-display text-2xl font-bold tabular-nums text-emerald-600">
                    {(result.overall_pass_rate * 100).toFixed(1)}%
                  </div>
                </div>
              </div>

              {result.columns.map((c) => (
                <div
                  key={c.column}
                  className="border border-zinc-950 p-4"
                  data-testid={`execute-column-${c.column}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <div className="overline text-[10px]">Column</div>
                      <div className="font-display font-bold">{c.column}</div>
                    </div>
                    {c.drift_detected ? (
                      <span
                        className="font-mono text-[11px] px-2 py-1 bg-[#FF2B2B] text-white inline-flex items-center gap-1"
                        data-testid={`drift-${c.column}`}
                      >
                        <TrendUp size={12} weight="bold" /> DRIFT
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] px-2 py-1 bg-emerald-600 text-white inline-flex items-center gap-1">
                        <CheckCircle size={12} weight="bold" /> STABLE
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 font-mono text-xs">
                    {(c.checks || []).map((chk) => (
                      <div
                        key={chk.rule_id}
                        className="flex justify-between border-t border-zinc-200 pt-1"
                      >
                        <span className="text-zinc-700">
                          {chk.type}{" "}
                          <span className="text-zinc-400">[{chk.severity}]</span>
                        </span>
                        <span
                          className={chk.failures > 0 ? "text-[#FF2B2B]" : "text-emerald-700"}
                        >
                          {chk.failures}/{chk.checks_run} fail ·{" "}
                          {(chk.pass_rate * 100).toFixed(1)}% pass
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="border border-dashed border-zinc-400 p-8 text-center">
              <Warning size={28} className="mx-auto text-zinc-400" />
              <div className="font-mono text-xs text-zinc-500 mt-2">
                No execution yet. Run the rules to see results.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
