export type DateParse = { ok: true; iso: string } | { ok: false };

function build(y: number, m: number, d: number): DateParse {
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1) return { ok: false };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { ok: false };
  return { ok: true, iso: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` };
}

/** Accepts dd/mm/yyyy (also - or .), ISO yyyy-mm-dd (optionally with a time part) and Excel serial numbers. */
export function parseDate(input: string): DateParse {
  const s = input.trim();
  if (!s) return { ok: false };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return build(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return build(+m[3], +m[2], +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    const dt = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    return build(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return { ok: false };
}

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}
