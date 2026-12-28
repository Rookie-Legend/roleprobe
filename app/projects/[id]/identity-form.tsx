"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { parseResources } from "@/lib/resources";
import { errorMessage, sendJson } from "@/lib/send-json";

export function IdentityForm({ projectId, recordTypes }: { projectId: string; recordTypes: string[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setSaving(true);
    setError(null);
    try {
      await sendJson(`/api/projects/${projectId}/identities`, "POST", {
        name: form.get("name"),
        role: form.get("role"),
        token: form.get("token"),
        // Left out when empty, because it is optional.
        expiredToken: form.get("expiredToken") || undefined,
        resources: parseResources(String(form.get("resources") ?? "")),
      });
      element.reset();
      router.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit} autoComplete="off">
      <label>
        Name
        <input name="name" required maxLength={100} />
      </label>
      <label>
        Role
        <input name="role" required maxLength={100} placeholder="employee" />
      </label>
      <label>
        Token
        <input name="token" type="password" required autoComplete="off" />
      </label>
      <label>
        Expired token (optional)
        <input name="expiredToken" type="password" autoComplete="off" />
      </label>
      <label>
        Records this user owns, one type per line
        <textarea name="resources" rows={3} placeholder={(recordTypes.length ? recordTypes : ["payslip"]).map((type) => `${type}: 101`).join("\n")} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={saving}>
        {saving ? "Saving..." : "Add test user"}
      </button>
    </form>
  );
}
