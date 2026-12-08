import type { CavityAssignment, ConnectorInstance, ProjectData, Selection, WireInstance } from "../model/project";
import type { CostReport, GaugeFacts, PinDestinations } from "../model/calc";
import { devicePin, partLabel, type Library } from "../model/library";
import { TrashIcon } from "./icons";
import {
  BLANK_END,
  addWireAtCavity,
  changeConnectorPart,
  deleteWire,
  duplicateWireToNextPin,
  endChoices,
  endLabel,
  otherEnd,
  parseEnd,
  patchItem,
  setOtherEnd,
  setWireType,
  wireCategoryPatch,
  wiresAtCavity,
} from "../logic/projectEdit";
import { GoesToInput } from "./GoesToInput";
import { terminatesAt } from "../logic/sheets";

/**
 * El pinout editable de un conector, una fila por vía: función, categoría, a
 * dónde va, cable y color. Escribir en una vía vacía crea el cable. Lo usan la
 * pestaña Connectors y la ventana del doble clic en el diagrama.
 */
export function ConnectorPinout({ project, library, connector: c, report, destinations, gauges, selection, onSelect, setProject, apply, onOpenLibrary }: {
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
      <div className="cn-table-box">
        <table className="cn-pinout">
          <thead>
            <tr>
              <th className="cn-col-pin">Pin</th>
              <th className="cn-col-function">Function</th>
              <th className="cn-col-cat">Category</th>
              <th>Goes to</th>
              <th className="cn-col-wire">Wire</th>
              <th className="cn-col-color">Color</th>
              <th className="cn-col-len">Length</th>
              {showExternal && <th>External reference</th>}
              <th className="cn-col-actions"></th>
            </tr>
          </thead>
          <tbody>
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
                        className="cn-cell"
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
                    <td className="cn-col-cat">
                      {w && (
                        <select className="cn-cell" value={w.signal_type_id ?? ""} onChange={(e) => setWire(w, wireCategoryPatch(library, w, e.currentTarget.value ? Number(e.currentTarget.value) : null))} aria-label="Category">
                          <option value="">—</option>
                          {library.signal_types.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                        </select>
                      )}
                    </td>
                    <td>
                      <GoesToInput
                        key={w ? `${w.id}-${endLabel(project, otherEnd(w, cav.id))}` : "new"}
                        choices={choices}
                        initial={w ? endLabel(project, otherEnd(w, cav.id)).replace(/^—$/, "") : ""}
                        onCommit={(text) => {
                          if (!text && !w) return;
                          const end = text ? parseEnd(project, library, text) : BLANK_END;
                          if (!end) return apply(`"${text}" isn't a pin, splice, ground or component of this project (if two have that name, pick one from the list).`);
                          if (w) return apply(setOtherEnd(project, w.id, cav.id, end));
                          const created = addWireAtCavity(project, library, gauges, cav.id);
                          if (typeof created === "string") return apply(created);
                          apply(setOtherEnd(created.project, created.wireId, cav.id, end));
                          onSelect({ kind: "wire", id: created.wireId });
                        }}
                      />
                      {i === 0 && wires.some((x) => otherEnd(x, cav.id).kind === "splice") && (
                        <span className="cn-final" title="Where this pin ends, through the splice">→ {terminatesAt(project, library, destinations.get(cav.id))}</span>
                      )}
                    </td>
                    <td className="cn-col-wire">
                      {w && (
                        <select className="cn-cell" value={w.library_part_id} onChange={(e) => setProject(setWireType(project, w.id, Number(e.currentTarget.value)))} aria-label="Wire type">
                          {!library.wire_defs.some((d) => d.part_id === w.library_part_id) && <option value={w.library_part_id}>{partLabel(library, w.library_part_id)}</option>}
                          {library.wire_defs.map((d) => <option key={d.part_id} value={d.part_id}>{[d.gauge, d.spec].filter(Boolean).join(" · ") || partLabel(library, d.part_id)}</option>)}
                        </select>
                      )}
                    </td>
                    <td className="cn-col-color">
                      {w && <input className="cn-cell" value={w.color ?? ""} onChange={(e) => setWire(w, { color: e.currentTarget.value || null })} placeholder="—" aria-label="Color" />}
                    </td>
                    <td className="cn-col-len">
                      {w && (cut ? (
                        <>
                          {cut.cut_length_mm.toFixed(0)}
                          <span className={cut.manual ? "cn-len-tag manual" : "cn-len-tag"}>{cut.manual ? "manual" : "auto"}</span>
                        </>
                      ) : (
                        <span className="hint" title="No route yet: set where it goes, or a length by hand in the Inspector">—</span>
                      ))}
                    </td>
                    {showExternal && (
                      <td>
                        {i === 0 && (
                          <input className="cn-cell" value={cav.external_reference ?? ""} onChange={(e) => setCavity(cav.id, { external_reference: e.currentTarget.value || null })} placeholder="what's on the other side" aria-label="External reference" />
                        )}
                      </td>
                    )}
                    <td className="cn-col-actions">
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
          </tbody>
        </table>
      </div>
    </>
  );
}
