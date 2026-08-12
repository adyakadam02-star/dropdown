import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  headers: { "Content-Type": "application/json" },
});

export async function analyzeText({ name, csvText, enrich = true, columns = null }) {
  const { data } = await api.post("/analyze/text", {
    name,
    csv_text: csvText,
    enrich,
    columns: columns && columns.length ? columns : null,
  });
  return data;
}

export async function analyzeUpload(file, enrich = true, columns = null) {
  const fd = new FormData();
  fd.append("file", file);
  let url = `${API}/analyze/upload?enrich=${enrich}`;
  if (columns && columns.length) {
    url += `&columns=${encodeURIComponent(columns.join(","))}`;
  }
  const { data } = await axios.post(url, fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function analyzeSql({ name, connectionString, query, enrich = true, columns = null }) {
  const { data } = await api.post("/analyze/sql", {
    name,
    connection_string: connectionString,
    query,
    enrich,
    columns: columns && columns.length ? columns : null,
  });
  return data;
}

export async function analyzeDatabricks({
  name,
  connectionId,
  serverHostname,
  httpPath,
  accessToken,
  catalog,
  schema,
  query,
  enrich = true,
  columns = null,
}) {
  const body = connectionId
    ? { name, connection_id: connectionId, query, enrich }
    : {
        name,
        server_hostname: serverHostname,
        http_path: httpPath,
        access_token: accessToken,
        catalog: catalog || null,
        schema: schema || null,
        query,
        enrich,
      };
  body.columns = columns && columns.length ? columns : null;
  const { data } = await api.post("/analyze/databricks", body, { timeout: 180000 });
  return data;
}

export async function testDatabricks({ serverHostname, httpPath, accessToken }) {
  const { data } = await api.post(
    "/databricks/test",
    {
      server_hostname: serverHostname,
      http_path: httpPath,
      access_token: accessToken,
    },
    { timeout: 180000 }
  );
  return data;
}

// ---- Saved Databricks connections ----

export async function listDatabricksConnections() {
  const { data } = await api.get("/connections/databricks");
  return data;
}

export async function createDatabricksConnection({
  name,
  serverHostname,
  httpPath,
  accessToken,
  catalog,
  schema,
}) {
  const { data } = await api.post("/connections/databricks", {
    name,
    server_hostname: serverHostname,
    http_path: httpPath,
    access_token: accessToken,
    catalog: catalog || null,
    schema: schema || null,
  });
  return data;
}

export async function deleteDatabricksConnection(id) {
  const { data } = await api.delete(`/connections/databricks/${id}`);
  return data;
}

export async function testSavedDatabricksConnection(id) {
  const { data } = await api.post(`/connections/databricks/${id}/test`, {}, { timeout: 180000 });
  return data;
}

// ---- Databricks metadata browsing ----
// resolver = { connectionId } OR { serverHostname, httpPath, accessToken }
function dbxBody(resolver, extra = {}) {
  const base = resolver.connectionId
    ? { connection_id: resolver.connectionId }
    : {
        server_hostname: resolver.serverHostname,
        http_path: resolver.httpPath,
        access_token: resolver.accessToken,
      };
  return { ...base, ...extra };
}

export async function browseDbxCatalogs(resolver) {
  const { data } = await api.post("/databricks/catalogs", dbxBody(resolver), { timeout: 180000 });
  return data.catalogs || [];
}

export async function browseDbxSchemas(resolver, catalog) {
  const { data } = await api.post("/databricks/schemas", dbxBody(resolver, { catalog }), { timeout: 180000 });
  return data.schemas || [];
}

export async function browseDbxTables(resolver, catalog, schema) {
  const { data } = await api.post("/databricks/tables", dbxBody(resolver, { catalog, schema }), { timeout: 180000 });
  return data.tables || [];
}

export async function browseDbxColumns(resolver, catalog, schema, table) {
  const { data } = await api.post("/databricks/columns", dbxBody(resolver, { catalog, schema, table }), { timeout: 180000 });
  return data.columns || [];
}

export async function listAnalyses() {
  const { data } = await api.get("/analyses");
  return data;
}

export async function getAnalysis(id) {
  const { data } = await api.get(`/analyses/${id}`);
  return data;
}

export async function deleteAnalysis(id) {
  const { data } = await api.delete(`/analyses/${id}`);
  return data;
}

export async function executeRules(id, csvText) {
  const { data } = await api.post(`/analyses/${id}/execute`, {
    csv_text: csvText,
  });
  return data;
}

export async function executeRulesUpload(id, file) {
  const fd = new FormData();
  fd.append("file", file);
  const { data } = await axios.post(`${API}/analyses/${id}/execute/upload`, fd, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function executeRulesSql(id, { name, connectionString, query }) {
  const { data } = await api.post(`/analyses/${id}/execute/sql`, {
    name,
    connection_string: connectionString,
    query,
  });
  return data;
}

export async function executeRulesDatabricks(id, {
  connectionId,
  serverHostname,
  httpPath,
  accessToken,
  catalog,
  schema,
  query,
}) {
  const body = connectionId
    ? { connection_id: connectionId, query }
    : {
        server_hostname: serverHostname,
        http_path: httpPath,
        access_token: accessToken,
        catalog: catalog || null,
        schema: schema || null,
        query,
      };
  const { data } = await api.post(`/analyses/${id}/execute/databricks`, body, {
    timeout: 180000,
  });
  return data;
}

export async function listExecutions(id) {
  const { data } = await api.get(`/analyses/${id}/executions`);
  return data;
}

export async function updateRules(id, column, rules) {
  const { data } = await api.put(`/analyses/${id}/rules`, { column, rules });
  return data;
}

export function exportUrl(id, fmt) {
  return `${API}/analyses/${id}/export/${fmt}`;
}

export async function listNotifications() {
  const { data } = await api.get("/notifications");
  return data;
}

export async function markNotificationRead(id) {
  const { data } = await api.post(`/notifications/${id}/read`);
  return data;
}

export async function markAllNotificationsRead() {
  const { data } = await api.post("/notifications/read-all");
  return data;
}

export async function clearNotifications() {
  const { data } = await api.delete("/notifications");
  return data;
}
