/** Calls RoleProbe's own API from the browser. Throws an Error with a message that can be shown to the user. */
export async function sendJson<T>(url: string, method: "POST" | "PATCH" | "DELETE", body: unknown = {}): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
  return data as T;
}

export const errorMessage = (cause: unknown) => (cause instanceof Error ? cause.message : "Something went wrong. Try again.");
