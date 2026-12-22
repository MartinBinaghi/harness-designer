/** Qué números acepta un campo. */
export interface NumberRules {
  /** Se puede dejar vacío (= sin dato, o el valor por defecto). */
  nullable?: boolean;
  min?: number;
  max?: number;
  /** Mayor que cero (no alcanza con `min = 0`). */
  positive?: boolean;
  integer?: boolean;
}

/** Lo escrito en un campo numérico: el número, `null` si está vacío y se puede, o `undefined` si no sirve (el campo vuelve a lo que tenía). */
export function readNumber(text: string, { nullable, min = 0, max = Infinity, positive, integer }: NumberRules): number | null | undefined {
  if (text.trim() === "") return nullable ? null : undefined;
  const n = Number(text);
  if (!Number.isFinite(n) || n < min || n > max || (positive && n <= 0) || (integer && !Number.isInteger(n))) return undefined;
  return n;
}
