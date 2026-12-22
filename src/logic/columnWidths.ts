/**
 * El ancho de las columnas de una tabla que se acomoda (components/DataTable):
 * las que eligió el usuario quedan como las dejó y las demás se reparten lo que
 * queda. Chequeado en tests/columnWidths.test.ts.
 */

export interface ColumnSize {
  id: string;
  /** El ancho con el que se lee bien lo habitual (px). */
  width: number;
  /** Lo menos que se achica sola, si la tabla no entra. Por defecto, su ancho: no se achica. */
  min?: number;
  /** Cuánto se lleva del lugar que sobra respecto de las demás. Por defecto, nada. */
  grow?: number;
}

/** Lo menos que se puede angostar una columna a mano. */
export const MIN_COLUMN = 36;

export type ChosenWidths = Record<string, number>;

/** El ancho de cada columna, en su orden, para una tabla con `available` px. */
export function columnWidths(columns: ColumnSize[], chosen: ChosenWidths, available: number): number[] {
  const widths = columns.map((c) => chosen[c.id] ?? c.width);
  const free = columns.map((c) => chosen[c.id] === undefined);
  const room = available - widths.reduce((a, b) => a + b, 0);
  // Lo que sobra va a las que crecen; lo que falta sale de las que se pueden achicar, en proporción.
  const share = columns.map((c, i) => (free[i] ? (room > 0 ? (c.grow ?? 0) : c.width - (c.min ?? c.width)) : 0));
  const total = share.reduce((a, b) => a + b, 0);
  if (total === 0) return widths;
  const given = room > 0 ? room : Math.max(room, -total);
  // Redondeado por la suma, para que el total sea justo el ancho de la tabla.
  let [exact, placed] = [0, 0];
  return widths.map((w, i) => {
    exact += w + (given * share[i]) / total;
    const width = Math.round(exact) - placed;
    placed += width;
    return width;
  });
}

/**
 * Lo elegido al mover el borde de la columna `index` a `width`. Las de la
 * izquierda quedan fijas como se ven: si no, se acomodarían y el borde no
 * seguiría al mouse.
 */
export function resizedColumns(columns: ColumnSize[], chosen: ChosenWidths, current: number[], index: number, width: number): ChosenWidths {
  const next = { ...chosen };
  for (let i = 0; i < index; i++) next[columns[i].id] = current[i];
  next[columns[index].id] = Math.max(MIN_COLUMN, Math.round(width));
  return next;
}
