import { partName, type Part } from "../model/library.ts";

/**
 * Cómo se busca una parte, en la biblioteca y donde se la elige: por su nombre
 * (Martin, 2026-12-15: acordarse del número era tedioso). El número de parte de
 * una que tiene nombre se mira recién si ningún nombre coincide, para que
 * no meta resultados que no se buscaban. Sin nombre, su número es el nombre.
 */
export interface SearchText {
  main: (string | null | undefined)[];
  fallback: (string | null | undefined)[];
}

/** Sin mayúsculas, acentos ni rayas largas: "0.35–0.5" se encuentra con guion. */
const normal = (text: string) =>
  text.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[–—]/g, "-").toLowerCase();
const joined = (texts: (string | null | undefined)[]) => normal(texts.filter(Boolean).join(" "));

/** Los que tienen todas las palabras escritas, en cualquier orden ("female dt 2"); sin nada escrito, todos. */
export function searchParts<T>(items: T[], query: string, textOf: (item: T) => SearchText): T[] {
  const words = normal(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return items;
  const matching = (text: (item: T) => string) => items.filter((item) => words.every((w) => text(item).includes(w)));
  const byName = matching((item) => joined(textOf(item).main));
  return byName.length > 0 ? byName : matching((item) => joined([...textOf(item).main, ...textOf(item).fallback]));
}

/** `text` empieza con `start`, sin cortar un número por la mitad: "34-way" no empieza con "3". */
const startsWith = (text: string, start: string) => text.startsWith(start) && !(/\d$/.test(start) && /^\d/.test(text.slice(start.length)));

/** Para elegir de una lista: primero lo que empieza como lo escrito ("DT 2" antes que "DT 12-way" y "DTM 2-way"). */
export function bestFirst<T>(items: T[], query: string, labelOf: (item: T) => string): T[] {
  const q = normal(query).trim();
  const words = q.split(/\s+/);
  const rank = (item: T) => {
    const label = normal(labelOf(item));
    if (startsWith(label, q)) return 0;
    const tokens = label.split(/[\s(]+/);
    return words.every((w) => tokens.some((t) => startsWith(t, w))) ? 1 : 2;
  };
  return q ? items.map((item) => ({ item, rank: rank(item) })).sort((a, b) => a.rank - b.rank).map((x) => x.item) : items;
}

/** En las pestañas de la biblioteca: también la descripción, el fabricante y los datos propios de ese tipo de parte. */
export const libraryPartText = (part: Part | undefined, ...extra: (string | null | undefined)[]): SearchText => ({
  main: [part && partName(part), part?.description, part?.manufacturer, ...extra],
  fallback: [part?.part_number],
});
