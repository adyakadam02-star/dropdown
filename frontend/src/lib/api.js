import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  headers: { "Content-Type": "application/json" },
});

export async function analyzeText({ name, csvText, enrich = true }) {
  const { data } = await api.post("/analyze/text", {
    name,
    csv_text: csvText,
    enrich,
  });
  return data;
}

export async function analyzeUpload(file, enrich = true) {
  const fd = new FormData();
  fd.append("file", file);
  const { data } = await axios.post(
    `${API}/analyze/upload?enrich=${enrich}`,
    fd,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return data;
}

export async function analyzeSql({ name, connectionString, query, enrich = true }) {
  const { data } = await api.post("/analyze/sql", {
    name,
    connection_string: connectionString,
    query,
    enrich,
  });
  return data;
}

export async function analyzeDatabricks({
  name,
  serverHostname,
  httpPath,
  accessToken,
  catalog,
  schema,
  query,
  enrich = true,
}) {
  const { data } = await api.post(
    "/analyze/databricks",
    {
      name,
      server_hostname: serverHostname,
      http_path: httpPath,
      access_token: accessToken,
      catalog: catalog || null,
      schema: schema || null,
      query,
      enrich,
    },
    { timeout: 180000 }
  );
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
  name,
  serverHostname,
  httpPath,
  accessToken,
  catalog,
  schema,
  query,
}) {
  const { data } = await api.post(
    `/analyses/${id}/execute/databricks`,
    {
      name,
      server_hostname: serverHostname,
      http_path: httpPath,
      access_token: accessToken,
      catalog: catalog || null,
      schema: schema || null,
      query,
    },
    { timeout: 180000 }
  );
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
