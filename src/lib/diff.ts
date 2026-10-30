export type DiffKind = "added" | "removed" | "changed" | "same";
export type DiffRow = { path: string; kind: DiffKind; before?: unknown; after?: unknown };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Flatten two JSON values into per-path rows (dot paths, [i] for arrays), marking what changed. Pure. */
export function diffJson(before: unknown, after: unknown): DiffRow[] {
  const rows: DiffRow[] = [];
  const walk = (b: unknown, a: unknown, path: string) => {
    if (isObj(b) || isObj(a)) {
      if ((b === undefined || b === null || isObj(b)) && (a === undefined || a === null || isObj(a))) {
        const bo = isObj(b) ? b : {};
        const ao = isObj(a) ? a : {};
        const keys = [...new Set([...Object.keys(bo), ...Object.keys(ao)])].sort();
        if (keys.length === 0) return leaf(b, a, path);
        for (const k of keys) walk(bo[k], ao[k], path ? `${path}.${k}` : k);
        return;
      }
    }
    if (Array.isArray(b) && Array.isArray(a)) {
      const n = Math.max(b.length, a.length);
      if (n === 0) return leaf(b, a, path);
      for (let i = 0; i < n; i++) walk(b[i], a[i], `${path}[${i}]`);
      return;
    }
    leaf(b, a, path);
  };
  const leaf = (b: unknown, a: unknown, path: string) => {
    if (b === undefined && a === undefined) return;
    const p = path || "(value)";
    if (b === undefined && a !== undefined) rows.push({ path: p, kind: "added", after: a });
    else if (a === undefined && b !== undefined) rows.push({ path: p, kind: "removed", before: b });
    else if (equal(b, a)) rows.push({ path: p, kind: "same", before: b, after: a });
    else rows.push({ path: p, kind: "changed", before: b, after: a });
  };
  walk(before ?? undefined, after ?? undefined, "");
  return rows;
}

export const changedCount = (rows: DiffRow[]) => rows.filter((r) => r.kind !== "same").length;

/** Short display form of a JSON leaf. */
export function formatValue(v: unknown): string {
  if (v === undefined) return "";
  if (v === null) return "null";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}
