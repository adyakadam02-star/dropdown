import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plug, FloppyDisk, Trash, CheckCircle, Lightning } from "@phosphor-icons/react";
import {
  listDatabricksConnections,
  createDatabricksConnection,
  deleteDatabricksConnection,
  testSavedDatabricksConnection,
  testDatabricks,
} from "@/lib/api";

const inputCls =
  "w-full border border-zinc-950 px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#002FA7] focus:ring-offset-2";

// Reusable Databricks connection selector.
// Calls onChange({ connectionId } | { serverHostname, httpPath, accessToken, catalog, schema })
export default function DatabricksConnectionPicker({ prefix = "dbx", onChange }) {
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
      toast.success(`Connected · ${(res.catalogs || []).length} catalogs`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Test failed");
    } finally {
      setTesting(false);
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
        {testing ? "Testing… (may cold-start)" : "Test connection"}
      </button>
    </div>
  );
}
