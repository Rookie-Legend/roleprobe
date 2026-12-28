"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { pathParameters, suggestResourceType } from "@/lib/openapi/path";
import type { PolicyInput } from "@/lib/policy";
import { sendJson } from "@/lib/send-json";

interface Props {
  endpoint: {
    id: string;
    method: string;
    path: string;
    summary: string | null;
    policy: PolicyInput["policy"] | null;
    allowedRoles: string[];
    resourceType: string | null;
  };
  requiresLogin: boolean | null;
}

const splitRoles = (text: string) => text.split(",").map((role) => role.trim()).filter(Boolean);

export function EndpointRow({ endpoint, requiresLogin }: Props) {
  const router = useRouter();
  const [policy, setPolicy] = useState<PolicyInput["policy"] | "">(endpoint.policy ?? "");
  const [roles, setRoles] = useState(endpoint.allowedRoles.join(", "));
  const [resourceType, setResourceType] = useState(endpoint.resourceType ?? suggestResourceType(endpoint.path) ?? "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  const label = `${endpoint.method} ${endpoint.path}`;
  const edited = () => {
    setStatus("idle");
    setError(null);
  };

  function buildInput(): PolicyInput | null {
    switch (policy) {
      case "":
        return null;
      case "OWNER":
        return { policy, resourceType, allowedRoles: splitRoles(roles) };
      case "ROLES":
        return { policy, allowedRoles: splitRoles(roles) };
      default:
        return { policy };
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const input = buildInput();
    if (!input) return;
    setStatus("saving");
    setError(null);
    try {
      await sendJson(`/api/endpoints/${endpoint.id}`, "PATCH", input);
      setStatus("saved");
      router.refresh();
    } catch (cause) {
      setStatus("idle");
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    }
  }

  return (
    <tr>
      <td>
        <code>
          <strong>{endpoint.method}</strong> {endpoint.path}
        </code>
        {endpoint.summary && <div className="muted">{endpoint.summary}</div>}
      </td>
      <td>{requiresLogin === null ? "Nothing" : requiresLogin ? "Login needed" : "Public"}</td>
      <td>
        <form className="policy" onSubmit={handleSubmit}>
          <select
            aria-label={`Who may call ${label}`}
            value={policy}
            onChange={(event) => {
              setPolicy(event.target.value as PolicyInput["policy"]);
              edited();
            }}
          >
            <option value="" disabled>
              Not reviewed
            </option>
            <option value="PUBLIC">Public</option>
            <option value="AUTHENTICATED">Any logged-in user</option>
            {pathParameters(endpoint.path).length > 0 && <option value="OWNER">Owner only</option>}
            <option value="ROLES">Specific roles</option>
          </select>
          {policy === "OWNER" && (
            <label>
              Record type
              <input
                required
                value={resourceType}
                onChange={(event) => {
                  setResourceType(event.target.value);
                  edited();
                }}
              />
            </label>
          )}
          {(policy === "OWNER" || policy === "ROLES") && (
            <label>
              {policy === "OWNER" ? "Roles that see every record (optional)" : "Roles, separated by commas"}
              <input
                required={policy === "ROLES"}
                value={roles}
                onChange={(event) => {
                  setRoles(event.target.value);
                  edited();
                }}
              />
            </label>
          )}
          <button type="submit" aria-label={`Save ${label}`} disabled={policy === "" || status === "saving"}>
            {status === "saving" ? "Saving..." : "Save"}
          </button>
          <span role="status">{status === "saved" && "Saved"}</span>
          {error && (
            <span className="error" role="alert">
              {error}
            </span>
          )}
        </form>
      </td>
    </tr>
  );
}
