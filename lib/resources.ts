/**
 * Reads owned records typed as text, one type per line: "payslip: 101, 102".
 * Throws an Error with a readable message if a line is not in that form.
 */
export function parseResources(text: string): { type: string; id: string }[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const [type = "", ...rest] = line.split(":");
      const ids = rest.join(":").split(",").map((id) => id.trim()).filter(Boolean);
      if (!type.trim() || ids.length === 0) throw new Error(`Write records as "type: id, id". Check the line "${line}".`);
      return ids.map((id) => ({ type: type.trim(), id }));
    });
}
