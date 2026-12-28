/** Names of the parameters in a path: "/a/{x}/b/{y}" gives ["x", "y"]. */
export function pathParameters(path: string): string[] {
  return [...path.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1] ?? "");
}

/**
 * Guesses what kind of record a path returns, using its last parameter:
 * "/payslips/{payslipId}" gives "payslip" and "/payslips/{id}" gives "payslips".
 * Only a starting point. The user can change it.
 */
export function suggestResourceType(path: string): string | null {
  const parameter = pathParameters(path).at(-1);
  if (!parameter) return null;
  const name = parameter.replace(/[_-]?id$/i, "");
  if (name) return name;
  return path.slice(0, path.lastIndexOf("{")).split("/").filter(Boolean).at(-1) ?? null;
}
