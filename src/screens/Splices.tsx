import { useState, type ReactNode } from "react";
import type { ComponentInstance, GroundPoint, ProjectData, Selection, SpliceInstance } from "../model/project";
import type { Library } from "../model/library";
import { HiddenField } from "../components/HiddenField";
import { TrashIcon } from "../components/icons";
import { addJunction, deleteJunction, endLabel, patchItem, wiresAtJunction, type JunctionKind } from "../logic/projectEdit";
import { nodeName } from "../logic/nodeLabels";
import { allPlaces, movedTo, nodePlaces, placeValue, type Place, type PlaceOption } from "../logic/placement";
import { NumberInput } from "../components/NumberInput";
import { PartSelect } from "../components/PartSelect";
import { SearchSelect } from "../components/SearchSelect";
import { DataTable, type Column } from "../components/DataTable";
import { useBreakoutNumbers } from "../components/BreakoutNumbers";

/**
 * Splices, masas y componentes (plan 7.3): donde se unen o terminan cables
 * fuera de un conector. Acá se crean, se borran y se carga todo lo suyo (Martin,
 * 2026-12-22: la parte y la ubicación estaban solo en el Inspector). Los cables se
 * les conectan desde el pinout de Conectores ("Goes to": SP1, G1, R1).
 */

const KINDS: [JunctionKind, string, string][] = [
  ["splice", "Splices", "splice"],
  ["ground", "Grounds", "ground"],
  ["component", "Components", "component"],
];
const LIST = { splice: "splice_instances", ground: "ground_points", component: "component_instances" } as const;

const columns = (kind: JunctionKind): Column[] => [
  { id: "id", label: "ID", width: 60 },
  { id: "name", label: "Name", width: 140, min: 105, grow: 2 },
  { id: "part", label: kind === "ground" ? "Terminal" : "Part", width: 160, min: 134, grow: 1 },
  { id: "where", label: "Location", width: 220, min: 150, grow: 2, title: kind === "ground" ? "The node it is at" : "At a node, or on a segment at some distance from one of its ends" },
  ...(kind === "ground"
    ? []
    : [
        { id: "distance", label: "Distance", width: 84, numeric: true, title: "On a segment: how far it is from the end it is measured from (mm)" },
        { id: "from", label: "Measured from", width: 130, min: 110, grow: 1, title: "On a segment: which of its two ends" },
      ]),
  { id: "joins", label: "Joins", width: 220, min: 130, grow: 4, title: "The other end of each wire that reaches it" },
  ...(kind === "splice" ? [{ id: "hidden", label: "Hidden", width: 70, title: "Not in this version of the harness: the splice and all its wires" }] : []),
  { id: "actions", width: 44 },
];

/** Lo que une: la otra punta de cada cable ("Coil 1:1"), que es como se lo reconoce; el ID del cable no dice nada. */
function joined(project: ProjectData, kind: JunctionKind, id: number): string {
  const key = { splice: "splice_id", ground: "ground_point_id", component: "component_instance_id" } as const;
  return wiresAtJunction(project, kind, id)
    .map((w) => {
      const label = endLabel(project, w.end_a[key[kind]] === id ? w.end_b : w.end_a);
      return label === "—" ? `${w.short_id} (no other end yet)` : label;
    })
    .join(", ");
}

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

export default function Splices({ project, setProject, library, selection, onSelect }: Props) {
  const [notice, setNotice] = useState("");
  const numbers = useBreakoutNumbers();
  if (!project) return <p>Open or load a project first (Topology tab).</p>;

  function add(kind: JunctionKind) {
    const result = addJunction(project!, library, kind);
    if (typeof result === "string") return setNotice(result);
    setNotice("");
    setProject(result.project);
    onSelect({ kind, id: result.id });
    window.setTimeout(() => document.getElementById(`junction-${kind}-${result.id}`)?.focus(), 50);
  }

  const places = { any: allPlaces(project, numbers), nodes: nodePlaces(project, numbers) };
  // Los terminales (ojales, AMP 6.3…) se cargan como conectores de una sola vía (plan 4.1).
  const terminals = library.connector_defs.filter((d) => d.cavities.length === 1);
  const parts: Record<"splice" | "component", { part_id: number }[]> = { splice: library.splice_defs, component: library.component_defs };
  const shared = { project, setProject, selection, onSelect };

  return (
    <>
      <p className="hint hint-line">Wires reach them from a connector's pinout (Goes to) or from Wires. A splice between two points goes on their segment, at its distance from one end.</p>
      {notice && <p className="diagram-notice">{notice}</p>}
      {KINDS.map(([kind, title, noun]) => (
        <section key={kind}>
          <h3>{title}</h3>
          {project[LIST[kind]].length > 0 && (
            <DataTable id={`junctions-${kind}`} columns={columns(kind)}>
              {kind === "ground"
                ? project.ground_points.map((g) => (
                    <Row key={g.id} {...shared} kind={kind} noun={noun} item={g}>
                      <td>
                        <PartSelect library={library} defs={terminals} value={g.terminal_library_part_id} empty="—" onChange={(id) => setProject(patchItem(project, "ground_points", g.id, { terminal_library_part_id: id }))} />
                      </td>
                      <td>
                        <SearchSelect value={`node:${g.node_id}`} options={places.nodes} onChange={(v) => v && setProject(patchItem(project, "ground_points", g.id, { node_id: Number(v.split(":")[1]) }))} />
                      </td>
                    </Row>
                  ))
                : (kind === "splice" ? project.splice_instances : project.component_instances).map((item) => (
                    <Row key={item.id} {...shared} kind={kind} noun={noun} item={item}>
                      <td>
                        <PartSelect
                          library={library}
                          defs={parts[kind]}
                          value={item.library_part_id}
                          onChange={(id) => id !== null && setProject(patchItem(project, LIST[kind], item.id, { library_part_id: id }))}
                        />
                      </td>
                      <PlaceCells project={project} item={item} places={places.any} numbers={numbers} onChange={(place) => setProject(patchItem(project, LIST[kind], item.id, place))} />
                    </Row>
                  ))}
            </DataTable>
          )}
          <button className="button-ghost-accent" onClick={() => add(kind)}>+ New {noun}</button>
        </section>
      ))}
    </>
  );
}

/** Una fila: lo común de los tres (ID, nombre, qué une, borrar) y, en el medio, la pieza y el lugar (`children`). */
function Row({ project, setProject, selection, onSelect, kind, noun, item, children }: {
  project: ProjectData;
  setProject: (p: ProjectData) => void;
  selection: Selection;
  onSelect: (s: Selection) => void;
  kind: JunctionKind;
  noun: string;
  item: SpliceInstance | GroundPoint | ComponentInstance;
  children: ReactNode;
}) {
  const hidden = "hidden" in item && item.hidden;
  const set = (patch: { short_id?: string; name?: string }) => setProject(patchItem(project, LIST[kind], item.id, patch));
  return (
    <tr
      className={`selectable-row${selection?.kind === kind && selection.id === item.id ? " selected-row" : ""}${hidden ? " hidden-row" : ""}`}
      onClick={() => onSelect({ kind, id: item.id })}
    >
      <td className="mono"><input value={item.short_id} aria-label="ID" onChange={(e) => set({ short_id: e.currentTarget.value })} /></td>
      <td><input id={`junction-${kind}-${item.id}`} value={item.name} placeholder="name" aria-label={`${item.short_id} name`} onChange={(e) => set({ name: e.currentTarget.value })} /></td>
      {children}
      <td>{joined(project, kind, item.id) || <span className="hint">no wires yet</span>}</td>
      {"hidden" in item && (
        <td>
          <HiddenField hidden={item.hidden} kind="splice" onChange={(next) => setProject(patchItem(project, "splice_instances", item.id, { hidden: next }))} bare />
        </td>
      )}
      <td className="row-actions">
        <button
          className="icon-button"
          onClick={(e) => {
            e.stopPropagation();
            setProject(deleteJunction(project, kind, item.id));
          }}
          title={`Delete ${noun} (its wires keep going, with that end empty)`}
          aria-label={`Delete ${noun}`}
        >
          <TrashIcon />
        </button>
      </td>
    </tr>
  );
}

/** Dónde está un splice o componente: el lugar y, si es un tramo, a cuánto y de qué punta. */
function PlaceCells({ project, item, places, numbers, onChange }: { project: ProjectData; item: Place; places: PlaceOption[]; numbers?: Map<number, number>; onChange: (place: Partial<Place>) => void }) {
  const segment = project.segments.find((s) => s.id === item.segment_id);
  return (
    <>
      <td><SearchSelect value={placeValue(item)} options={places} onChange={(v) => v && onChange(movedTo(project, item, v))} /></td>
      <td className="num">
        {segment && <NumberInput value={item.offset_from_end_mm ?? 0} aria-label="Distance (mm)" onCommit={(mm) => onChange({ offset_from_end_mm: mm })} />}
      </td>
      <td>
        {segment && (
          <select value={item.offset_from_node_id ?? ""} aria-label="Measured from" onChange={(e) => onChange({ offset_from_node_id: Number(e.currentTarget.value) })}>
            {[segment.node_a_id, segment.node_b_id].map((id) => <option key={id} value={id}>{nodeName(project, id, numbers)}</option>)}
          </select>
        )}
      </td>
    </>
  );
}
