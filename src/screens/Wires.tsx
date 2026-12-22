import { useState } from "react";
import type { ProjectData, Selection, WireInstance } from "../model/project";
import type { ElectricalReport, WireElectrical } from "../model/calc";
import { partLabel, type Library } from "../model/library";
import { TrashIcon } from "../components/icons";
import { deleteWire, endLabel, newWire, setWireEnd, setWireType, wireCategoryPatch } from "../logic/projectEdit";
import { endChoices } from "../logic/goesTo";
import { ColorInput } from "../components/ColorInput";
import { DataTable, type Column } from "../components/DataTable";
import { EndInput } from "../components/EndInput";
import { NumberInput } from "../components/NumberInput";
import { formatVolts } from "../logic/electrical";
import { connectorName, endId, spliceName } from "../logic/names";

/** A cavity end's parent connector, if any — used by the connector filter. */
function cavityConnectorShortId(project: ProjectData, cavityAssignmentId: number | null): string | null {
  if (cavityAssignmentId === null) return null;
  const connector = project.connector_instances.find((c) => c.cavities.some((cav) => cav.id === cavityAssignmentId));
  return connector?.short_id ?? null;
}

const columns = (dropLimitV: number, withCables: boolean): Column[] => [
  { id: "id", label: "ID", width: 70 },
  { id: "name", label: "Name", width: 150, min: 110, grow: 3 },
  { id: "from", label: "From", width: 160, min: 125, grow: 3 },
  { id: "to", label: "To", width: 160, min: 125, grow: 3 },
  { id: "type", label: "Type", width: 150, min: 120, grow: 1 },
  // Solo si hay alguno: es raro, y vacía ocupaba el lugar de las demás.
  ...(withCables ? [{ id: "cable", label: "Cable", width: 64, title: "The bought multi-conductor cable it is a conductor of (chosen in the Inspector)" }] : []),
  { id: "color", label: "Color", width: 108, min: 90, grow: 1 },
  { id: "category", label: "Category", width: 88 },
  { id: "load", label: "Load A", width: 70, numeric: true, title: "What the load it feeds draws (A), for the voltage drop. Empty on the wire feeding a splice: what goes out of it (the pin it comes from is marked as the source, in the Inspector)." },
  { id: "protection", label: "Prot. A", width: 72, numeric: true, title: "Protection: limit of what feeds it, a PDM channel or a fuse (A). The wire and its contacts must take it. Empty: the one of its circuit." },
  { id: "drop", label: "Drop", width: 72, numeric: true, title: `Voltage drop from the source of the circuit to this wire's end (limit ${dropLimitV.toFixed(2)} V, set in the harness data)` },
  { id: "actions", width: 44 },
];

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Corriente y caída de tensión que calcula el núcleo; null mientras no llegan. */
  electrical: ElectricalReport | null;
  /** Cables que no van en esta versión del arnés (de un conector oculto): se ven atenuados. */
  hiddenWires: Set<number>;
}

export default function Wires({ project, setProject, library, selection, onSelect, electrical, hiddenWires }: Props) {
  const [search, setSearch] = useState("");
  const [connectorFilter, setConnectorFilter] = useState("");
  const [gaugeFilter, setGaugeFilter] = useState("");
  const [notice, setNotice] = useState("");

  if (!project) {
    return <p>Open or load a project first (Topology tab).</p>;
  }

  function update(id: number, patch: Partial<WireInstance>) {
    if (!project) return;
    setProject({ ...project, wire_instances: project.wire_instances.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  }

  function remove(id: number) {
    if (!project) return;
    setProject(deleteWire(project, id)); // también lo saca de su grupo de trenzado
  }

  function add() {
    if (!project) return;
    if (library.wire_defs.length === 0) {
      alert("Add at least one wire in Library → Wires before adding one here.");
      return;
    }
    setProject({ ...project, wire_instances: [...project.wire_instances, newWire(project, library.wire_defs[0].part_id)] });
  }

  function gaugeOf(wire: WireInstance): string | null {
    return library.wire_defs.find((wd) => wd.part_id === wire.library_part_id)?.gauge ?? null;
  }

  function wireTouchesConnector(wire: WireInstance, shortId: string): boolean {
    return (
      cavityConnectorShortId(project!, wire.end_a.cavity_assignment_id) === shortId ||
      cavityConnectorShortId(project!, wire.end_b.cavity_assignment_id) === shortId
    );
  }

  const gauges = Array.from(new Set(library.wire_defs.map((wd) => wd.gauge))).sort();
  const electricalOf = new Map((electrical?.wires ?? []).map((e) => [e.wire_id, e]));
  const spliceId = (id: number) => {
    const s = project.splice_instances.find((x) => x.id === id);
    return s ? spliceName(s) : `SP${id}`;
  };

  /**
   * Lo deducido por el núcleo (la suma en un splice, la protección del circuito):
   * el valor en gris dentro del campo vacío, y de dónde sale al pasar el mouse
   * (en la celda no entra).
   */
  function loadHint(e: WireElectrical | undefined): { placeholder: string; title?: string } {
    if (e?.load_a == null || e.load_from_splice_id == null) return { placeholder: "—" };
    const splice = spliceId(e.load_from_splice_id);
    const from = e.load_split ? `its share of what ${splice} feeds, split by resistance with the other wires feeding it in parallel` : `what ${splice} feeds, added up`;
    return { placeholder: e.load_a.toFixed(1), title: `${e.load_a.toFixed(1)} A: ${from}. A value set here wins.` };
  }
  function protectionHint(e: WireElectrical | undefined): { placeholder: string; title?: string } {
    if (e?.protection_a == null || !e.protection_from_circuit) return { placeholder: "—" };
    return { placeholder: e.protection_a.toFixed(1), title: `${e.protection_a.toFixed(1)} A: the largest protection of its circuit` };
  }
  const limit = project.project.voltage_drop_limit_v;

  const visibleWires = project.wire_instances.filter((wire) => {
    if (connectorFilter && !wireTouchesConnector(wire, connectorFilter)) return false;
    if (gaugeFilter && gaugeOf(wire) !== gaugeFilter) return false;
    if (search) {
      const haystack = [
        wire.short_id,
        wire.specific_name ?? "",
        wire.color ?? "",
        endLabel(project, wire.end_a),
        endLabel(project, wire.end_b),
        // Por el ID también se encuentra, aunque no se muestre (logic/names.ts).
        endId(project, wire.end_a),
        endId(project, wire.end_b),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  // Una sola lista de destinos para toda la tabla: un desplegable con todas las vías en
  // cada fila hacía lenta la pestaña (miles de opciones con un conector de 61 vías).
  const choices = endChoices(project, library);
  const withCables = project.cable_instances.length > 0;
  function endInput(wire: WireInstance, side: "end_a" | "end_b") {
    return (
      <EndInput
        project={project!}
        library={library}
        choices={choices}
        end={wire[side]}
        label={`${wire.short_id} ${side === "end_a" ? "from" : "to"}`}
        fn={wire.specific_name}
        other={side === "end_a" ? wire.end_b : wire.end_a}
        onChange={(end) => {
          const done = setWireEnd(project!, library, wire, side, end);
          if (typeof done === "string") return done;
          setProject(done.project);
          setNotice(done.note ?? "");
          if (done.wireId !== wire.id) onSelect({ kind: "wire", id: done.wireId });
        }}
        onProblem={setNotice}
      />
    );
  }

  return (
    <div className="fill-screen">
      <div className="toolbar">
        <button className="button-ghost-accent" onClick={add}>+ New wire</button>
        <input type="search" value={search} onChange={(e) => setSearch(e.currentTarget.value)} placeholder="Search name, color, end, ID…" aria-label="Search wires" style={{ width: "18em" }} />
        <select aria-label="Only wires of this connector" value={connectorFilter} onChange={(e) => setConnectorFilter(e.currentTarget.value)}>
          <option value="">All connectors</option>
          {[...project.connector_instances]
            .sort((a, b) => connectorName(a).localeCompare(connectorName(b), undefined, { numeric: true }))
            .map((c) => <option key={c.id} value={c.short_id}>{connectorName(c)}</option>)}
        </select>
        <select aria-label="Only this gauge" value={gaugeFilter} onChange={(e) => setGaugeFilter(e.currentTarget.value)}>
          <option value="">All gauges</option>
          {gauges.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <span className="status">{visibleWires.length} of {project.wire_instances.length} wires</span>
      </div>
      {notice && <p className="diagram-notice">{notice}</p>}

      <DataTable id="wires" fill columns={columns(limit, withCables)}>
          {visibleWires.map((wire) => (
            <tr
              key={wire.id}
              className={`selectable-row${selection?.kind === "wire" && selection.id === wire.id ? " selected-row" : ""}${hiddenWires.has(wire.id) ? " hidden-row" : ""}`}
              title={hiddenWires.has(wire.id) ? "Not in this version of the harness (hidden connector): not cut nor bought" : undefined}
              onClick={() => onSelect({ kind: "wire", id: wire.id })}
            >
              <td className="mono"><input value={wire.short_id} aria-label="ID" onChange={(e) => update(wire.id, { short_id: e.currentTarget.value })} /></td>
              <td><input value={wire.specific_name ?? ""} aria-label={`${wire.short_id} name`} onChange={(e) => update(wire.id, { specific_name: e.currentTarget.value || null })} /></td>
              <td>{endInput(wire, "end_a")}</td>
              <td>{endInput(wire, "end_b")}</td>
              <td>
                <select value={wire.library_part_id} aria-label={`${wire.short_id} type`} onChange={(e) => setProject(setWireType(project, wire.id, Number(e.currentTarget.value)))}>
                  {!library.wire_defs.some((d) => d.part_id === wire.library_part_id) && <option value={wire.library_part_id}>{partLabel(library, wire.library_part_id)}</option>}
                  {library.wire_defs.map((wd) => <option key={wd.part_id} value={wd.part_id}>{partLabel(library, wd.part_id)}</option>)}
                </select>
              </td>
              {withCables && <td className="mono">{project.cable_instances.find((c) => c.id === wire.cable_instance_id)?.short_id ?? ""}</td>}
              <td><ColorInput project={project} color={wire.color} onChange={(color) => update(wire.id, { color })} /></td>
              <td>
                <select value={wire.signal_type_id ?? ""} aria-label={`${wire.short_id} category`} onChange={(e) => update(wire.id, wireCategoryPatch(library, wire, e.currentTarget.value ? Number(e.currentTarget.value) : null))}>
                  <option value="">—</option>
                  {library.signal_types.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                </select>
              </td>
              <td className="num">
                <NumberInput nullable value={wire.load_current_a} {...loadHint(electricalOf.get(wire.id))} onCommit={(v) => update(wire.id, { load_current_a: v })} />
              </td>
              <td className="num">
                <NumberInput nullable value={wire.protection_current_a} positive {...protectionHint(electricalOf.get(wire.id))} onCommit={(v) => update(wire.id, { protection_current_a: v })} />
              </td>
              <td className={(electricalOf.get(wire.id)?.circuit_drop_v ?? 0) > limit ? "num over-limit" : "num"}>
                {formatVolts(electricalOf.get(wire.id)?.circuit_drop_v ?? null)}
              </td>
              <td className="row-actions">
                <button className="icon-button" onClick={() => remove(wire.id)} title="Delete wire" aria-label="Delete wire">
                  <TrashIcon />
                </button>
              </td>
            </tr>
          ))}
      </DataTable>
    </div>
  );
}
