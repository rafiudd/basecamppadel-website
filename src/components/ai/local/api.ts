/** Fetch helper for the local AI studio routes (/api/ai-local/...): JSON in/out, error message on failure. */
export async function studioApi<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Gagal (HTTP ${res.status})`);
  return data as T;
}

export function jobFileUrl(jobId: string, file: string, version?: string): string {
  return `/api/ai-local/jobs/${encodeURIComponent(jobId)}/${file}${version ? `?v=${encodeURIComponent(version)}` : ""}`;
}
