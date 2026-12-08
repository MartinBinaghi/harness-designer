import { useState, type ReactNode } from "react";
import { partName, type Library, type Part } from "../../model/library";

/** Piezas comunes de las pestañas de la biblioteca. */

export function matchesSearch(query: string, fields: (string | null | undefined)[]): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

/** Lo que se busca de una parte en cualquier pestaña: número o nombre, fabricante y descripción. */
export const partSearchFields = (part: Part | undefined) => [part?.part_number, part?.manufacturer, part?.description];

/**
 * El botón para cargar una parte nueva, arriba en cada pestaña. Pide primero el
 * nombre: sin él, la parte no se podría encontrar ni elegir en el arnés.
 * `make` devuelve la biblioteca con la parte nueva (última en `parts`).
 */
export function NewPart({ what, library, setLibrary, make, onAdded }: {
  what: string;
  library: Library;
  setLibrary: (l: Library) => void;
  make: (name: string) => Library;
  onAdded: (part: Part) => void;
}) {
  const [name, setName] = useState<string | null>(null);
  if (name === null) return <button className="button-primary new-part-button" onClick={() => setName("")}>+ New {what}</button>;

  const clean = name.trim();
  // Repetido solo entre partes del mismo tipo: un equipo se puede llamar como su conector.
  const made = clean ? make(clean) : null;
  const part = made?.parts[made.parts.length - 1];
  const repeated = part != null && library.parts.some((p) => p.category === part.category && partName(p).toLowerCase() === clean.toLowerCase());
  function add() {
    if (!made || !part || repeated) return;
    setLibrary(made);
    onAdded(part);
    setName(null);
    // Ya con la parte en pantalla: se enfoca su nombre, que también la trae a la vista.
    window.setTimeout(() => document.getElementById(`lib-part-${part.id}`)?.focus(), 50);
  }
  return (
    <form
      className="new-part"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
      onKeyDown={(e) => e.key === "Escape" && setName(null)}
    >
      <label>
        <span className="field-label">New {what}: part number or name</span>
        <input autoFocus value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="what you'll look for it by" />
      </label>
      <span className="new-part-actions">
        <button type="submit" className="button-primary" disabled={!made || repeated}>Add to library</button>
        <button type="button" onClick={() => setName(null)}>Cancel</button>
      </span>
      {repeated && <p className="new-part-repeated" role="alert">There's already a part called {clean}.</p>}
    </form>
  );
}

/** Parte nueva, buscador y cuántas hay: igual en todas las pestañas que son una tabla. */
export function FilterBar({ add, search, setSearch, placeholder, count, total, children }: {
  add: ReactNode;
  search: string;
  setSearch: (s: string) => void;
  placeholder: string;
  count: number;
  total: number;
  children?: ReactNode;
}) {
  return (
    <div className="toolbar">
      {add}
      <input value={search} onChange={(e) => setSearch(e.currentTarget.value)} placeholder={placeholder} style={{ width: "16em" }} />
      {children}
      <span className="status">{count} of {total}</span>
    </div>
  );
}

/** El número de parte o nombre, grande, arriba de la ficha (conectores y dispositivos). */
export function PartNameField({ part, onPart }: { part: Part; onPart: (patch: Partial<Part>) => void }) {
  return (
    <label className="lib-detail-name">
      <span className="field-label">Part number or name</span>
      <input id={`lib-part-${part.id}`} className="lib-detail-pn" value={part.part_number} onChange={(e) => onPart({ part_number: e.currentTarget.value })} placeholder={partName(part)} />
    </label>
  );
}

/** Para el renglón elegido de una lista: que quede a la vista (una parte nueva va al final). */
export const scrollIntoList = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Columnas de toda parte: número de parte o nombre, fabricante y precio. */
export function PartFields({ part, onChange }: { part: Part; onChange: (patch: Partial<Part>) => void }) {
  return (
    <>
      <td><input id={`lib-part-${part.id}`} value={part.part_number} onChange={(e) => onChange({ part_number: e.currentTarget.value })} placeholder={partName(part)} aria-label="Part number or name" /></td>
      <td><input value={part.manufacturer ?? ""} onChange={(e) => onChange({ manufacturer: e.currentTarget.value || null })} placeholder="manufacturer" /></td>
      <td>
        <input
          type="number"
          value={part.price_usd ?? ""}
          onChange={(e) => onChange({ price_usd: e.currentTarget.value === "" ? null : Number(e.currentTarget.value) })}
          placeholder="USD"
        />
      </td>
    </>
  );
}

export interface TabProps {
  library: Library;
  setLibrary: (l: Library) => void;
  partById: (partId: number) => Part | undefined;
}

export const numberOrNull = (text: string) => (text === "" ? null : Number(text));
