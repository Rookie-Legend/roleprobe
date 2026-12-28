"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { sendJson } from "@/lib/send-json";

export function NewProjectForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    setSaving(true);
    setError(null);
    try {
      const { id } = await sendJson<{ id: string }>("/api/projects", "POST", {
        name: form.get("name"),
        baseUrl: form.get("baseUrl"),
        spec: file instanceof File ? await file.text() : "",
      });
      router.push(`/projects/${id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      setSaving(false);
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <label>
        Name
        <input name="name" required maxLength={100} />
      </label>
      <label>
        Base URL
        <input name="baseUrl" type="url" required placeholder="http://demo-api:4000" />
      </label>
      <label>
        OpenAPI 3 file (JSON or YAML)
        <input name="file" type="file" required accept=".json,.yaml,.yml" />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving}>
        {saving ? "Importing..." : "Create project"}
      </button>
    </form>
  );
}
