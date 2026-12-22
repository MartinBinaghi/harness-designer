import { useState, type ReactNode } from "react";
import type { Column } from "../../components/DataTable";
import { NumberInput } from "../../components/NumberInput";
import type { PartListKey, PartNaming } from "../../logic/libraryEdit";
import { partName, partNumberBeside, type Library, type Part } from "../../model/library";

/** Piezas comunes de las pestañas de la biblioteca. */

/**
 * El botón para cargar una parte nueva, arriba en cada pestaña. Pide primero el
 * nombre (o el número de parte): sin ninguno, no se la podría encontrar ni
 * elegir en el arnés.
 * `make` devuelve la biblioteca con la parte nueva (última en `parts`).
 */
export function NewPart({ what, library, setLibrary, make, onAdded }: {
  what: string;
  library: Library;
  setLibrary: (l: Library) => void;
  make: (naming: PartNaming) => Library;
  onAdded: (part: Part) => void;
}) {
  const [draft, setDraft] = useState<{ name: string; number: string } | null>(null);
  if (draft === null) return <button className="button-primary new-part-button" onClick={() => setDraft({ name: "", number: "" })}>+ New {what}</button>;

  const naming: PartNaming = { name: draft.name.trim() || null, part_number: draft.number.trim() };
  const made = naming.name || naming.part_number ? make(naming) : null;
  const part = made?.parts[made.parts.length - 1];
  // Repetido solo entre partes del mismo tipo: un equipo se puede llamar como su conector.
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const repeated = part && library.parts.find((p) => p.category === part.category && (same(partName(p), partName(part)) || (naming.part_number !== "" && same(p.part_number, naming.part_number))));
  function add() {
    if (!made || !part || repeated) return;
    setLibrary(made);
    onAdded(part);
    setDraft(null);
    // Ya con la parte en pantalla: se enfoca su nombre, que también la trae a la vista.
    window.setTimeout(() => document.getElementById(`lib-part-${part.id}`)?.focus(), 50);
  }
  return (
    <form
      className="new-part"
      data-draft
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
      onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
    >
      <label>
        <span className="field-label">New {what}: name</span>
        <input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.currentTarget.value })} placeholder="what you'll look for it by" />
      </label>
      <label>
        <span className="field-label">Part number</span>
        <input value={draft.number} onChange={(e) => setDraft({ ...draft, number: e.currentTarget.value })} placeholder="to buy it (optional)" />
      </label>
      <span className="new-part-actions">
        <button type="submit" className="button-primary" disabled={!made || repeated !== undefined}>Add to library</button>
        <button type="button" onClick={() => setDraft(null)}>Cancel</button>
      </span>
      {repeated && <p className="new-part-repeated" role="alert">There's already a part like this: {[partName(repeated), partNumberBeside(repeated)].filter(Boolean).join(" · ")}.</p>}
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
      <input type="search" value={search} onChange={(e) => setSearch(e.currentTarget.value)} placeholder={placeholder} style={{ width: "16em" }} />
      {children}
      <span className="status">{count} of {total}</span>
    </div>
  );
}

/** El nombre, grande, y el número de parte, arriba de la ficha (conectores y dispositivos). */
export function PartNameField({ part, onPart }: { part: Part; onPart: (patch: Partial<Part>) => void }) {
  return (
    <>
      <label className="lib-detail-name">
        <span className="field-label">Name</span>
        <input id={`lib-part-${part.id}`} className="lib-detail-title" value={part.name ?? ""} onChange={(e) => onPart({ name: e.currentTarget.value || null })} placeholder={partName(part)} />
      </label>
      <label className="lib-detail-name">
        <span className="field-label">Part number</span>
        <input className="lib-detail-pn" value={part.part_number} onChange={(e) => onPart({ part_number: e.currentTarget.value })} placeholder="to buy it" />
      </label>
    </>
  );
}

/** Para el renglón elegido de una lista: que quede a la vista (una parte nueva va al final). */
export const scrollIntoList = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Columnas de toda parte: nombre, número de parte, fabricante y precio (sus celdas, `PartFields`). */
export const PART_COLUMNS: Column[] = [
  { id: "name", label: "Name", width: 180, min: 120, grow: 3 },
  { id: "number", label: "Part number", width: 160, min: 110, grow: 2 },
  { id: "manufacturer", label: "Manufacturer", width: 140, min: 90, grow: 1 },
  { id: "price", label: "Price", width: 84, numeric: true, title: "USD, per unit or per meter" },
];

export function PartFields({ part, onChange }: { part: Part; onChange: (patch: Partial<Part>) => void }) {
  return (
    <>
      <td><input id={`lib-part-${part.id}`} className="lib-cell-name" value={part.name ?? ""} onChange={(e) => onChange({ name: e.currentTarget.value || null })} placeholder={partName(part)} aria-label="Name" /></td>
      <td><input value={part.part_number} onChange={(e) => onChange({ part_number: e.currentTarget.value })} placeholder="—" aria-label="Part number" /></td>
      <td><input value={part.manufacturer ?? ""} onChange={(e) => onChange({ manufacturer: e.currentTarget.value || null })} placeholder="—" aria-label="Manufacturer" /></td>
      <td className="num">
        <NumberInput nullable value={part.price_usd} placeholder="—" onCommit={(v) => onChange({ price_usd: v })} />
      </td>
    </>
  );
}

export interface TabProps {
  library: Library;
  setLibrary: (l: Library) => void;
  partById: (partId: number) => Part | undefined;
  /** Borra una parte; si alguien la usa, pregunta antes. `false` = no se borró. */
  deletePart: (subtypeKey: PartListKey, partId: number) => Promise<boolean>;
}
