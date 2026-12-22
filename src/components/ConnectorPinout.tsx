import type { CavityAssignment, ConnectorInstance, ProjectData, Selection, WireInstance } from "../model/project";
import type { CostReport, GaugeFacts, PinDestinations } from "../model/calc";
import { devicePin, partLabel, type Library } from "../model/library";
import { TrashIcon } from "./icons";
import {
  addWireAtCavity,
  cavityEnd,
  changeConnectorPart,
  connectFromPin,
  deleteWire,
  duplicateWireToNextPin,
  otherEnd,
  patchItem,
  setWireType,
  wireCategoryPatch,
  wiresAtCavity,
} from "../logic/projectEdit";
import { endChoices, pinFacts } from "../logic/goesTo";
import { terminatesAt } from "../logic/sheets";
import { ColorInput } from "./ColorInput";
import { DataTable, type Column } from "./DataTable";
import { EndInput } from "./EndInput";

const COLUMNS: Column[] = [
  { id: "pin", label: "Pin", width: 58 },
  { id: "function", label: "Function", width: 150, min: 105, grow: 3 },
  { id: "category", label: "Category", width: 86 },
  { id: "goes-to", label: "Goes to", width: 170, min: 130, grow: 3, title: "Where the wire ends: a pin, splice or ground. Type part of its name, or of what it does" },
  { id: "wire", label: "Wire", width: 166, min: 148, grow: 1 },
  { id: "color", label: "Color", width: 104, min: 88, grow: 1 },
  { id: "length", label: "Length", width: 78, numeric: true, title: "Cut length (mm): the route through the segments plus the margin. By hand: in the Inspector" },
];
const EXTERNAL: Column = { id: "external", label: "External reference", width: 170, min: 130, grow: 2 };
const ACTIONS: Column = { id: "actions", width: 152 };

/**
 * El pinout editable de un conector, una fila por vía: función, categoría, a
 * dónde va, cable y color. Escribir en una vía vacía crea el cable. Lo usan la
 * pestaña Connectors y la ventana del doble clic en el diagrama.
 */
export function ConnectorPinout({ project, library, connector: c, report, destinations, gauges, selection, onSelect, setProject, apply, onOpenLibrary, fill }: {
  project: ProjectData;
  library: Library;
  connector: ConnectorInstance;
  report: CostReport | null;
  /** "Termina en" de cada vía con cable (por id de vía), calculado por el núcleo. */
  destinations: Map<number, PinDestinations>;
  /** Calibres ya interpretados por el núcleo, para el tipo de un cable nuevo. */
  gauges: GaugeFacts | null;
  selection: Selection;
  onSelect: (s: Selection) => void;
  setProject: (p: ProjectData) => void;
  /** Un cambio del proyecto, o el aviso de por qué no se pudo. */
  apply: (r: ProjectData | string) => void;
  onOpenLibrary: () => void;
  /** La tabla ocupa el alto que queda en la pantalla (DataTable). */
  fill?: boolean;
}) {
  const setCavity = (cavityId: number, patch: Partial<CavityAssignment>) =>
    setProject(patchItem(project, "connector_instances", c.id, { cavities: c.cavities.map((cav) => (cav.id === cavityId ? { ...cav, ...patch } : cav)) }));
  const setWire = (w: WireInstance, patch: Partial<WireInstance>) => setProject(patchItem(project, "wire_instances", w.id, patch));
  const def = library.connector_defs.find((d) => d.part_id === c.library_part_id);
  const showExternal = c.is_interconnect || c.cavities.some((cav) => cav.external_reference);
  const choices = endChoices(project, library);

  // Las vías se copian de la biblioteca al poner el conector en el arnés: si
  // después cambian allá, acá no se enteran solas.
  const inLibrary = new Set(def?.cavities.map((cav) => cav.cavity_id));
  const gone = c.cavities.filter((cav) => !inLibrary.has(cav.cavity_id));
  const pinsChanged = def != null && def.cavities.length > 0 && (gone.length > 0 || def.cavities.length !== c.cavities.length);
  const lostWires = gone.reduce((n, cav) => n + wiresAtCavity(project, cav.id).length, 0);

  function newWire(cavityId: number, patch: Partial<WireInstance> = {}) {
    const result = addWireAtCavity(project, library, gauges, cavityId);
    if (typeof result === "string") return apply(result);
    apply(patchItem(result.project, "wire_instances", result.wireId, patch));
    onSelect({ kind: "wire", id: result.wireId });
  }

  return (
    <>
      {pinsChanged && (
        <div className="cn-pins-changed" role="status">
          <span>
            {partLabel(library, c.library_part_id)} now has {def!.cavities.length} pins in the library; here it has {c.cavities.length}.
            {lostWires > 0 && ` ${lostWires} wire${lostWires === 1 ? "" : "s"} on pins it no longer has will be left without that end.`}
          </span>
          <button className="button-primary" onClick={() => apply(changeConnectorPart(project, library, c.id, c.library_part_id, c.device_connector_id))}>
            Update the pins
          </button>
        </div>
      )}
      {c.cavities.length === 0 && def?.cavities.length === 0 && (
        <div className="cn-pins-changed" role="status">
          <span>{partLabel(library, c.library_part_id)} has no pins in the library yet: add them in Library → Connectors → Cavities.</span>
          <button onClick={onOpenLibrary}>Open Library</button>
        </div>
      )}
      <DataTable id="pinout" className="cn-pinout" fill={fill} columns={[...COLUMNS, ...(showExternal ? [EXTERNAL] : []), ACTIONS]}>
            {c.cavities.flatMap((cav) => {
              const wires = wiresAtCavity(project, cav.id);
              const pin = devicePin(library, c.device_connector_id, cav.cavity_id);
              const lines: (WireInstance | null)[] = wires.length > 0 ? wires : [null];
              return lines.map((w, i) => {
                const cut = w ? report?.cut_list.find((x) => x.wire_id === w.id) : undefined;
                const selected = w != null && selection?.kind === "wire" && selection.id === w.id;
                return (
                  // La clave es la vía + la posición: al escribir en un pin vacío se crea el cable y el campo no pierde el foco.
                  <tr key={`${cav.id}-${i}`} className={`${selected ? "selected-row " : ""}${i > 0 ? "cn-subrow" : ""}`} onClick={() => w && onSelect({ kind: "wire", id: w.id })}>
                    <td className="cn-col-pin">
                      {i === 0 ? cav.cavity_id : "↳"}
                      {i === 0 && pin?.name && <span className="cn-pin-name" title={pin.function ?? undefined}>{pin.name}</span>}
                      {i === 0 && cav.is_source && (
                        <span className="cn-pin-name cn-pin-source" title="The source of its circuit: set in the Inspector of its wire">
                          source
                        </span>
                      )}
                    </td>
                    <td>
                      <input
                       
                        value={w?.specific_name ?? ""}
                        placeholder={w ? "" : ["n/c", pin?.function].filter(Boolean).join(" · ")}
                        aria-label={`Pin ${cav.cavity_id} function`}
                        onChange={(e) => {
                          const v = e.currentTarget.value || null;
                          if (w) setWire(w, { specific_name: v });
                          else if (v) newWire(cav.id, { specific_name: v });
                        }}
                      />
                    </td>
                    <td>
                      {w && (
                        <select value={w.signal_type_id ?? ""} onChange={(e) => setWire(w, wireCategoryPatch(library, w, e.currentTarget.value ? Number(e.currentTarget.value) : null))} aria-label="Category">
                          <option value="">—</option>
                          {library.signal_types.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                        </select>
                      )}
                    </td>
                    <td>
                      {/* La fila es de la vía: si pasa a mostrar otro cable, lo que quedó escrito del anterior no es suyo. */}
                      <EndInput
                        key={w?.id ?? "new"}
                        project={project}
                        library={library}
                        choices={choices}
                        end={w && otherEnd(w, cav.id)}
                        label={`Pin ${cav.cavity_id} goes to`}
                        fn={w?.specific_name}
                        other={cavityEnd(cav.id)}
                       
                        onChange={(end) => {
                          const done = connectFromPin(project, library, gauges, cav.id, w?.id ?? null, end);
                          if (typeof done === "string") return done;
                          apply(done.project);
                          if (done.note) apply(done.note);
                          if (done.wireId !== w?.id) onSelect({ kind: "wire", id: done.wireId });
                        }}
                        onProblem={apply}
                      />
                      {i === 0 && wires.some((x) => otherEnd(x, cav.id).kind === "splice") ? (
                        <span className="cell-note" title="Where this pin ends, through the splice">→ {terminatesAt(project, library, destinations.get(cav.id))}</span>
                      ) : (
                        w && pinFacts(project, library, otherEnd(w, cav.id)) && <span className="cell-note">{pinFacts(project, library, otherEnd(w, cav.id))}</span>
                      )}
                    </td>
                    <td>
                      {w && (
                        <select value={w.library_part_id} onChange={(e) => setProject(setWireType(project, w.id, Number(e.currentTarget.value)))} aria-label="Wire type">
                          {!library.wire_defs.some((d) => d.part_id === w.library_part_id) && <option value={w.library_part_id}>{partLabel(library, w.library_part_id)}</option>}
                          {library.wire_defs.map((d) => <option key={d.part_id} value={d.part_id}>{[d.gauge, d.spec].filter(Boolean).join(" · ") || partLabel(library, d.part_id)}</option>)}
                        </select>
                      )}
                    </td>
                    <td>
                      {w && <ColorInput project={project} color={w.color} onChange={(color) => setWire(w, { color })} />}
                    </td>
                    <td className="num">
                      {w && (cut ? (
                        <>
                          {cut.manual && <span className="cn-by-hand" title="Set by hand in the Inspector">by hand</span>}
                          {cut.cut_length_mm.toFixed(0)}
                        </>
                      ) : (
                        <span className="hint" title="No route yet: set where it goes, or a length by hand in the Inspector">—</span>
                      ))}
                    </td>
                    {showExternal && (
                      <td>
                        {i === 0 && (
                          <input value={cav.external_reference ?? ""} onChange={(e) => setCavity(cav.id, { external_reference: e.currentTarget.value || null })} placeholder="what's on the other side" aria-label="External reference" />
                        )}
                      </td>
                    )}
                    <td className="row-actions">
                      {w && (
                        <>
                          {i === 0 && (
                            <button className="link-button" onClick={(e) => { e.stopPropagation(); newWire(cav.id); }} title="Another wire from this pin">
                              + wire
                            </button>
                          )}
                          <button
                            className="link-button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const copied = duplicateWireToNextPin(project, w.id, cav.id);
                              if (typeof copied === "string") return apply(copied);
                              apply(copied.project);
                              onSelect({ kind: "wire", id: copied.wireId });
                            }}
                            title="Copy this row (function, category, type, color and destination, unless it is a pin) to the next free pin"
                          >
                            ↓ next
                          </button>
                          <button className="icon-button" onClick={(e) => { e.stopPropagation(); setProject(deleteWire(project, w.id)); }} title="Delete wire" aria-label="Delete wire">
                            <TrashIcon />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              });
            })}
      </DataTable>
    </>
  );
}
