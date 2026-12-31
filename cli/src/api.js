// Calls to a Small Hours server. Errors carry the server's message and the HTTP status.
export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function request(server, path, { apiKey, method = 'GET', body, fetchImpl = fetch, text: asText = false } = {}) {
  const headers = { Accept: 'application/json', 'User-Agent': 'smallhours-cli' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetchImpl(server + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (err) {
    throw new ApiError(`can't reach ${server} (${err.cause?.code || err.message})`, 0);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON, e.g. a proxy page */ }
  if (!res.ok) {
    const msg = data?.error || (/<title>([^<]*)/i.exec(text)?.[1]) || res.statusText;
    throw new ApiError(`${method} ${path}: ${res.status} ${msg}`, res.status);
  }
  if (asText && !/html/i.test(res.headers.get('content-type') || '')) return text;
  if (data === null && text) throw new ApiError(`${method} ${path}: the server did not answer with JSON (${(/<title>([^<]*)/i.exec(text)?.[1]) || 'unknown page'})`, res.status);
  return data;
}
