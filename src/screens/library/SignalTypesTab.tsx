import { useState } from "react";
import type { Library, SignalType } from "../../model/library";
import { TrashIcon } from "../../components/icons";
import { nextId } from "../../logic/projectEdit";
import { searchParts } from "../../logic/partSearch";
import { FilterBar } from "./shared";
import { DataTable, type Column } from "../../components/DataTable";

const COLUMNS: Column[] = [
  { id: "category", label: "Category", width: 220 },
  { id: "color", label: "Default color", width: 220 },
  { id: "actions", width: 44 },
];

export function SignalTypesTab({ library, setLibrary }: { library: Library; setLibrary: (l: Library) => void }) {
  const [search, setSearch] = useState("");

  function update(id: number, patch: Partial<SignalType>) {
    setLibrary({ ...library, signal_types: library.signal_types.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  }
  function add() {
    setSearch("");
    // Una sin nombre a la vez: dos con el mismo nombre no se pueden guardar.
    const blank = library.signal_types.find((s) => !s.name.trim());
    const id = blank?.id ?? nextId(library.signal_types.map((s) => s.id));
    if (!blank) setLibrary({ ...library, signal_types: [...library.signal_types, { id, name: "", default_color: "" }] });
    window.setTimeout(() => document.getElementById(`signal-type-${id}`)?.focus(), 50);
  }
  function remove(id: number) {
    setLibrary({ ...library, signal_types: library.signal_types.filter((s) => s.id !== id) });
  }

  const visible = searchParts(library.signal_types, search, (st) => ({ main: [st.name, st.default_color], fallback: [] }));

  return (
    <section>
      <p className="hint">
        The default wire color for each category (5V, GND, CAN, 12V…). Not just signal wires — any wire picks its
        suggested color from here based on what it carries.
      </p>
      <FilterBar add={<button className="button-primary" onClick={add}>+ New category</button>} search={search} setSearch={setSearch} placeholder="Search category, color…" count={visible.length} total={library.signal_types.length} />
      <DataTable id="library-categories" columns={COLUMNS}>
          {visible.map((st) => (
            <tr key={st.id}>
              <td><input id={`signal-type-${st.id}`} value={st.name} onChange={(e) => update(st.id, { name: e.currentTarget.value })} placeholder="e.g. 5V, GND, CAN" /></td>
              <td><input value={st.default_color} onChange={(e) => update(st.id, { default_color: e.currentTarget.value })} placeholder="e.g. violet" /></td>
              <td className="row-actions">
                <button className="icon-button" onClick={() => remove(st.id)} title="Delete" aria-label="Delete color">
                  <TrashIcon />
                </button>
              </td>
            </tr>
          ))}
      </DataTable>
    </section>
  );
}
