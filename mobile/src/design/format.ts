/** French decimal comma with fixed digits, thousands apart: 62.39 → "62,4", 10005.2 → "10 005,2". */
export function dec(value: number, digits = 1): string {
  const [whole, decimals] = value.toFixed(digits).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, "\u202f");
  return decimals ? `${grouped},${decimals}` : grouped;
}

/** Signed variant for discrepancies: -3.7 → "−3,7". */
export function signed(value: number, digits = 1): string {
  const body = dec(Math.abs(value), digits);
  return value > 0 ? `+${body}` : value < 0 ? `−${body}` : body;
}

/** ISO date or timestamp → French date: "2026-10-14…" → "14/10/2026" (empty when missing). */
export function frDate(value: string | null | undefined): string {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

/** A form label without its input hint: "Valable du (AAAA-MM-JJ)" → "Valable du". */
export function shown(label: string): string {
  return label.replace(/\s*\(AAAA-MM-JJ\)/, "");
}

/** Compact figure: 47 550 000 → "47,5 M", 18 420 → "18 k". */
export function short(n: number): string {
  if (n >= 1e9) return `${dec(n / 1e9, 1)} Md`;
  if (n >= 1e6) return `${dec(n / 1e6, 1)} M`;
  if (n >= 1e4) return `${dec(n / 1e3, 0)} k`;
  return Math.round(n).toLocaleString("fr-FR");
}
