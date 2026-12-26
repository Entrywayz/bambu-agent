export async function api<T = any>(
  path: string,
  opts: RequestInit = {},
): Promise<T> {
  const res = await fetch(path, opts);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body.detail) {
        detail =
          typeof body.detail === "string"
            ? body.detail
            : JSON.stringify(body.detail);
      }
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}
