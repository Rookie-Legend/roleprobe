"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, sendJson } from "@/lib/send-json";

/** Asks first, deletes, then goes to `nextPage` or refreshes this one. */
export function DeleteButton({ url, label, question, nextPage }: { url: string; label: string; question: string; nextPage?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (!window.confirm(question)) return;
    try {
      await sendJson(url, "DELETE");
      if (nextPage) router.push(nextPage);
      router.refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <>
      <button type="button" onClick={handleClick}>
        {label}
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
