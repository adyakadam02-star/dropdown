import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plug, FloppyDisk, Trash, Lightning, TreeStructure } from "@phosphor-icons/react";
import {
  listDatabricksConnections,
  createDatabricksConnection,
  deleteDatabricksConnection,
  testSavedDatabricksConnection,
  testDatabricks,
  browseDbxCatalogs,
  browseDbxSchemas,
  browseDbxTables,
  browseDbxColumns,
} from "@/lib/api";

const inputCls =
  "w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2";

// Reusable Databricks connection selector.
// Calls onChange({ connectionId } | { serverHostname, httpPath, accessToken, catalog, schema })
export default function DatabricksConnectionPicker({ prefix = "dbx", onChange, onTableSelected }) {
  const [conns, setConns] = useState([]);
  const [mode, setMode] = useState("saved"); // "saved" | "new"
  const [selectedId, setSelectedId] = useState("");

  const [host, setHost] = useState("");
  const [path, setPath] = useState("");
  const [token, setToken] = useState("");
  const [catalog, setCatalog] = useState("");
  const [schema, setSchema] = useState("");
  const [connName, setConnName] = useState("");

  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Metadata browser
  const [catalogs, setCatalogs] = useState([]);
  const [schemas, setSchemas] = useState([]);
  const [tables, setTables] = useState([]);
  const [selCatalog, setSelCatalog] = useState("");
  const [selSchema, setSelSchema] = useState("");
  const [selTable, setSelTable] = useState("");
  const [browsing, setBrowsing] = useState(false);

  const currentResolver = () =>
    mode === "saved"
      ? { connectionId: selectedId || null }
      : { serverHostname: host, httpPath: path, accessToken: token };

  const hasCreds = () =>
    mode === "saved" ? !!selectedId : !!(host && path && token);

  const load = async (selectId) => {
    try {
      const list = await listDatabricksConnections();
      setConns(list);
      if (list.length === 0) {
        setMode("new");
      } else if (selectId) {
        setMode("saved");
        setSelectedId(selectId);
      } else if (!selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (e) {
      /* silent */
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Report the resolver to the parent whenever inputs change.
  useEffect(() => {
    if (mode === "saved") {
      onChange?.({ connectionId: selectedId || null });
    } else {
      onChange?.({
        connectionId: null,
        serverHostname: host,
        httpPath: path,
        accessToken: token,
        catalog,
        schema,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedId, host, path, token, catalog, schema]);

  // Reset the metadata browser when the target connection changes.
  useEffect(() => {
    setCatalogs([]); setSchemas([]); setTables([]);
    setSelCatalog(""); setSelSchema(""); setSelTable("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedId]);

  const runTest = async () => {
    setTesting(true);
    try {
      let res;
      if (mode === "saved") {
        if (!selectedId) {
          toast.error("Select a saved connection first");
          setTesting(false);
          return;
        }
        res = await testSavedDatabricksConnection(selectedId);
      } else {
        if (!host || !path || !token) {
          toast.error("Fill hostname, HTTP path and token first");
          setTesting(false);
          return;
        }
        res = await testDatabricks({ serverHostname: host, httpPath: path, accessToken: token });
      }
      const cats = res.catalogs || [];
      setCatalogs(cats);
      setSchemas([]); setTables([]);
      setSelCatalog(""); setSelSchema(""); setSelTable("");
      toast.success(`Connected · ${cats.length} catalogs`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Test failed");
    } finally {
      setTesting(false);
    }
  };

  const pickCatalog = async (catalog) => {
    setSelCatalog(catalog);
    setSelSchema(""); setSelTable("");
    setSchemas([]); setTables([]);
    if (!catalog) return;
    setBrowsing(true);
    try {
      setSchemas(await browseDbxSchemas(currentResolver(), catalog));
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to load schemas");
    } finally {
      setBrowsing(false);
    }
  };

  const pickSchema = async (schema) => {
    setSelSchema(schema);
    setSelTable("");
    setTables([]);
    if (!schema) return;
    setBrowsing(true);
    try {
      setTables(await browseDbxTables(currentResolver(), selCatalog, schema));
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to load tables");
    } finally {
      setBrowsing(false);
    }
  };

  const pickTable = async (table) => {
    setSelTable(table);
    if (!table) return;
    setBrowsing(true);
    try {
      const cols = await browseDbxColumns(currentResolver(), selCatalog, selSchema, table);
      const query = `SELECT * FROM \`${selCatalog}\`.\`${selSchema}\`.\`${table}\` LIMIT 1000`;
      onTableSelected?.({ catalog: selCatalog, schema: selSchema, table, columns: cols, query });
      toast.success(`${cols.length} columns loaded from ${table}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to load columns");
    } finally {
      setBrowsing(false);
    }
  };

  const save = async () => {
    if (!host || !path || !token) {
      toast.error("Fill hostname, HTTP path and token to save");
      return;
    }
    setSaving(true);
    try {
      const created = await createDatabricksConnection({
        name: connName || host,
        serverHostname: host,
        httpPath: path,
        accessToken: token,
        catalog,
        schema,
      });
      toast.success("Connection saved");
      // reset new-form and switch to the saved connection
      setHost(""); setPath(""); setToken(""); setCatalog(""); setSchema(""); setConnName("");
      await load(created.id);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await deleteDatabricksConnection(id);
      toast.success("Connection removed");
      if (selectedId === id) setSelectedId("");
      await load();
    } catch (e) {
      toast.error("Delete failed");
    }
  };

  const selected = conns.find((c) => c.id === selectedId);

  return (
    <div className="space-y-4" data-testid={`${prefix}-connection-picker`}>
      <div className="flex items-center gap-2">
        <Lightning size={18} weight="fill" className="text-[#FF3621]" />
        <div className="font-display text-lg font-bold tracking-tight">
          Databricks connection
        </div>
      </div>

      {/* Mode toggle */}
      <div className="inline-flex border border-zinc-950">
        <button
          type="button"
          onClick={() => setMode("saved")}
          data-testid={`${prefix}-mode-saved`}
          className={`px-4 py-1.5 text-sm font-semibold ${
            mode === "saved" ? "bg-zinc-950 text-white" : "bg-white hover:bg-zinc-50"
          }`}
        >
          Saved connection
        </button>
        <button
          type="button"
          onClick={() => setMode("new")}
          data-testid={`${prefix}-mode-new`}
          className={`px-4 py-1.5 text-sm font-semibold border-l border-zinc-950 ${
            mode === "new" ? "bg-zinc-950 text-white" : "bg-white hover:bg-zinc-50"
          }`}
        >
          New credentials
        </button>
      </div>

      {mode === "saved" ? (
        <div className="space-y-3">
          {conns.length === 0 ? (
            <div className="border border-dashed border-zinc-400 p-4 font-mono text-xs text-zinc-500">
              No saved connections yet. Switch to “New credentials” to add one.
            </div>
          ) : (
            <>
              <label className="overline block mb-1">Choose a saved connection</label>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                data-testid={`${prefix}-connection-select`}
                className={inputCls}
              >
                <option value="">— Select —</option>
                {conns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.server_hostname}
                  </option>
                ))}
              </select>
              {selected && (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[11px] text-zinc-600">
                    {selected.http_path}
                    {selected.catalog ? ` · catalog: ${selected.catalog}` : ""}
                    {selected.schema ? ` · schema: ${selected.schema}` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => remove(selected.id)}
                    className="brutal-btn text-xs"
                    data-testid={`${prefix}-connection-delete`}
                  >
                    <Trash size={12} weight="bold" /> Remove
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="overline block mb-2">Connection name</label>
            <input
              type="text"
              value={connName}
              onChange={(e) => setConnName(e.target.value)}
              placeholder="My Prod Warehouse"
              data-testid={`${prefix}-conn-name`}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="overline block mb-2">Server hostname</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="adb-XXXX.azuredatabricks.net"
                data-testid={`${prefix}-host-input`}
                className={inputCls}
              />
            </div>
            <div>
              <label className="overline block mb-2">HTTP path</label>
              <input
                type="text"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="sql/protocolv1/o/.../..."
                data-testid={`${prefix}-path-input`}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className="overline block mb-2">Personal access token (dapi...)</label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="dapi••••••••••••••••••••••••"
              autoComplete="off"
              data-testid={`${prefix}-token-input`}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="overline block mb-2">Catalog (optional)</label>
              <input
                type="text"
                value={catalog}
                onChange={(e) => setCatalog(e.target.value)}
                placeholder="samples"
                data-testid={`${prefix}-catalog-input`}
                className={inputCls}
              />
            </div>
            <div>
              <label className="overline block mb-2">Schema (optional)</label>
              <input
                type="text"
                value={schema}
                onChange={(e) => setSchema(e.target.value)}
                placeholder="nyctaxi"
                data-testid={`${prefix}-schema-input`}
                className={inputCls}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="brutal-btn"
            data-testid={`${prefix}-save-connection`}
          >
            <FloppyDisk size={14} weight="bold" />
            {saving ? "Saving…" : "Save connection"}
          </button>
        </div>
      )}

      <button
        type="button"
        className="brutal-btn"
        onClick={runTest}
        disabled={testing}
        data-testid={`${prefix}-test-btn`}
      >
        <Plug size={14} weight="bold" />
        {testing ? "Connecting… (may cold-start)" : "Connect & browse"}
      </button>

      {/* Metadata browser: catalog → schema → table */}
      {catalogs.length > 0 && (
        <div className="border border-zinc-950 p-4 space-y-3" data-testid={`${prefix}-browser`}>
          <div className="overline flex items-center gap-2">
            <TreeStructure size={14} weight="bold" /> Browse
            {browsing && <span className="font-mono text-[10px] text-zinc-500 normal-case">loading…</span>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="overline block mb-1 text-[10px]">Catalog</label>
              <select
                value={selCatalog}
                onChange={(e) => pickCatalog(e.target.value)}
                data-testid={`${prefix}-catalog-select`}
                className={inputCls}
              >
                <option value="">— Select catalog —</option>
                {catalogs.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="overline block mb-1 text-[10px]">Schema</label>
              <select
                value={selSchema}
                onChange={(e) => pickSchema(e.target.value)}
                disabled={!selCatalog}
                data-testid={`${prefix}-schema-select`}
                className={inputCls}
              >
                <option value="">— Select schema —</option>
                {schemas.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="overline block mb-1 text-[10px]">Table</label>
              <select
                value={selTable}
                onChange={(e) => pickTable(e.target.value)}
                disabled={!selSchema}
                data-testid={`${prefix}-table-select`}
                className={inputCls}
              >
                <option value="">— Select table —</option>
                {tables.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          {selTable && (
            <div className="font-mono text-[11px] text-emerald-700">
              Selected: {selCatalog}.{selSchema}.{selTable} — query & columns auto-filled below.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
