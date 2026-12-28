"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { errorMessage, sendJson } from "@/lib/send-json";

export function StartScan({ projectId, ready }: { projectId: string; ready: boolean }) {
  const router = useRouter();
  const [allowUnsafeMethods, setAllowUnsafeMethods] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStarting(true);
    setError(null);
    try {
      const { id } = await sendJson<{ id: string }>(`/api/projects/${projectId}/scans`, "POST", { allowUnsafeMethods });
      router.push(`/scans/${id}`);
    } catch (cause) {
      setError(errorMessage(cause));
      setStarting(false);
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <label className="inline">
        <input type="checkbox" checked={allowUnsafeMethods} onChange={(event) => setAllowUnsafeMethods(event.target.checked)} />
        Also send POST, PUT, PATCH and DELETE. This can change or delete data in the API.
      </label>
      {!ready && <p className="muted">Add a test user and review at least one endpoint first.</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!ready || starting}>
        {starting ? "Starting..." : "Run scan"}
      </button>
    </form>
  );
}
