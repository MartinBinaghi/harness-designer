import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { CostReport, ElectricalReport, RouteLeg, WireCutLength, WireElectrical } from "../model/calc";
import { swatchBackground } from "../logic/sheets";
import { changeConnectorPart, connectFromPin, endLabel, nextCableShortId, nextId, patchItem, setCavitySource, setLeavesBackward, setWireCable, setWireType, usedCavities, wireCategoryPatch } from "../logic/projectEdit";
import type { ComponentInstance, ConnectorInstance, Finding, Node, ProjectData, Selection, SpliceInstance, WireEnd, WireInstance } from "../model/project";
import { partLabel, type Library } from "../model/library";
import { HiddenField } from "../components/HiddenField";
import { EndEditor } from "../components/EndEditor";
import { ConnectorViews } from "../components/ConnectorViews";
import { ConnectorPartSelect } from "../components/ConnectorPartSelect";
import { PartSelect } from "../components/PartSelect";
import { NODE_KINDS, NODE_KIND_LABELS, NODE_TERMINATIONS, NODE_TERMINATION_LABELS, nodeLabel } from "../logic/nodeLabels";
import { formatAmps, formatVolts } from "../logic/electrical";
import { componentName, connectorName, groundName, spliceName } from "../logic/names";

type Placed = Pick<SpliceInstance, "node_id" | "segment_id" | "offset_from_end_mm" | "offset_from_node_id">;

/**
 * Panel de detalle del elemento seleccionado (en cualquier pantalla). Todo lo
 * que muestra se edita acá mismo: cambia el proyecto igual que las tablas, así
 * que árbol, tablas, diagrama, esquema y chequeos se actualizan solos.
 */

const CONNECTOR_TERMINATIONS: Record<string, string> = {
  boot_straight: "Straight boot",
  boot_90: "90° boot",
  adhesive_heatshrink: "Adhesive heat-shrink",
  none: "None",
};

const numOrNull = (v: string) => (v === "" ? null : Number(v));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="inspector-field">
      <div className="field-label">{label}</div>
      <div className="inspector-field-value">{children}</div>
    </div>
  );
}

function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input className="inspector-input inspector-input-wide" value={value} placeholder={placeholder} onChange={(e) => onChange(e.currentTarget.value)} />;
}

/**
 * Ícono de info: la explicación aparece al pasar el mouse. Es el tooltip del
 * sistema (`title`), que nunca queda cortado por el borde del panel. Un campo
 * angosto no tiene lugar para explicarse adentro (Martin, 2026-11-21).
 */
function Info({ text }: { text: string }) {
  return (
    <span className="inspector-info" title={text} aria-label={text} role="img" tabIndex={0}>
      i
    </span>
  );
}

/**
 * Número: confirma con Enter o al salir del campo (un solo paso de undo), Esc
 * vuelve al valor guardado. `nullable` permite dejarlo vacío (= valor por
 * defecto); si no, un vacío o un valor fuera de rango se descarta. `positive`:
 * tiene que ser mayor que cero (no alcanza con `min = 0`). `placeholder`, solo
 * algo corto que entre en el campo ("default", un valor deducido); la
 * explicación va en `info`.
 */
function NumberInput({ value, onCommit, unit, nullable, placeholder, info, min = 0, positive = false }: {
  value: number | null;
  onCommit: (v: number | null) => void;
  unit?: string;
  nullable?: boolean;
  placeholder?: string;
  info?: string;
  min?: number;
  positive?: boolean;
}) {
  const commit = (text: string) => {
    const next = numOrNull(text);
    if (next === null ? !nullable : !(next >= min) || (positive && next <= 0)) return;
    if (next !== value) onCommit(next);
  };
  return (
    <span className="inspector-input-row">
      <input
        key={value ?? "empty"}
        className="inspector-input"
        type="number"
        min={min}
        defaultValue={value ?? ""}
        placeholder={placeholder}
        onBlur={(e) => commit(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit(e.currentTarget.value);
          if (e.key === "Escape") e.currentTarget.value = value === null ? "" : String(value);
        }}
      />
      {unit}
      {info && <Info text={info} />}
    </span>
  );
}

function Select<T extends string | number>({ value, options, onChange, empty }: {
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T | null) => void;
  /** Texto de la opción "ninguno"; sin esto no se puede dejar vacío. */
  empty?: string;
}) {
  // Si el valor actual no está entre las opciones (p. ej. parte que no está en la biblioteca), se muestra igual.
  const missing = value !== null && !options.some((o) => o.value === value);
  return (
    <select
      className="inspector-input inspector-input-wide"
      value={value ?? ""}
      onChange={(e) => {
        const raw = e.currentTarget.value;
        if (raw === "") return onChange(null);
        const match = options.find((o) => String(o.value) === raw);
        onChange(match ? match.value : (raw as T));
      }}
    >
      {(empty !== undefined || value === null) && <option value="">{empty ?? "—"}</option>}
      {missing && <option value={value}>{String(value)} (missing)</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

/**
 * Recorrido y largo de un cable: los segmentos por los que pasa, el largo con
 * trenzado, el margen y el de corte (o el puesto a mano). Lo calcula el backend.
 */
function WireLength({ wire, report, projectRevision }: { wire: WireInstance; report: CostReport | null; projectRevision: number }) {
  const [route, setRoute] = useState<RouteLeg[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void invoke<RouteLeg[] | null>("wire_route", { wireId: wire.id }).then((r) => {
      if (!cancelled) setRoute(r);
    });
    return () => {
      cancelled = true;
    };
  }, [projectRevision, wire.id]);
  if (route === undefined || !report) return <span className="hint">…</span>;
  const info: { route: RouteLeg[] | null; cut: WireCutLength | undefined } = { route, cut: report.cut_list.find((c) => c.wire_id === wire.id) };
  const legs = info.route ?? [];
  return (
    <div className="inspector-length">
      {info.route === null ? (
        <span className="hint">No route: both ends need a place in the topology.</span>
      ) : (
        <span>
          {legs.map((l) => `S${l.segment_id} ${(l.end_mm - l.start_mm).toFixed(0)}${l.straight ? " straight" : ""}`).join(" → ") || "same node"} ={" "}
          {legs.reduce((t, l) => t + l.end_mm - l.start_mm, 0).toFixed(0)} mm
        </span>
      )}
      {info.cut && (
        <span>
          {info.cut.manual
            ? `Cut ${info.cut.cut_length_mm.toFixed(0)} mm, set by hand`
            : `With twist ${info.cut.length_with_twist_mm.toFixed(0)} mm + ${info.cut.margin_pct.toFixed(0)}% → cut ${info.cut.cut_length_mm.toFixed(0)} mm`}
        </span>
      )}
    </div>
  );
}

/**
 * Las vías del cable que pueden ser la fuente de su circuito: de ahí sale la
 * corriente (salida del PDM, pin que trae el 12V de otro arnés) o ahí vuelve un
 * retorno. Con ella el núcleo sabe qué cables alimentan cada splice; las masas
 * ya cuentan como fuente solas.
 */
function WireSource({ project, wire, setProject }: { project: ProjectData; wire: WireInstance; setProject: (p: ProjectData) => void }) {
  const ends = [wire.end_a, wire.end_b].filter((e) => e.kind === "cavity" && e.cavity_assignment_id !== null);
  const pins = ends.filter((e, i) => ends.findIndex((x) => x.cavity_assignment_id === e.cavity_assignment_id) === i);
  if (pins.length === 0) return <span className="hint">Only a pin can be a source (a ground point counts by itself).</span>;
  const isSource = (id: number) => project.connector_instances.some((c) => c.cavities.some((cav) => cav.id === id && cav.is_source));
  return (
    <div className="inspector-length">
      {pins.map((end) => {
        const id = end.cavity_assignment_id as number;
        return (
          <label key={id} className="inspector-check" title="Where the current of its circuit comes into the harness (a PDM output, a pin bringing 12V from another harness), or where a return goes back out of it (a ground through a connector). Needed to work out the currents at splices.">
            <input type="checkbox" checked={isSource(id)} onChange={(e) => setProject(setCavitySource(project, id, e.currentTarget.checked))} /> {endLabel(project, end)} is the source (the current comes in, or a return goes back, here)
          </label>
        );
      })}
    </div>
  );
}

/** Consumo deducido por el núcleo en el splice que alimenta: el valor, en gris en el campo vacío, y de dónde sale. */
function wireLoadHint(project: ProjectData, electrical: ElectricalReport | null, wireId: number): { placeholder?: string; info: string } {
  const what = "What the thing it feeds draws (A): for the voltage drop and the capacity checks.";
  const e = electrical?.wires.find((x) => x.wire_id === wireId);
  if (e?.load_a == null || e.load_from_splice_id === null) return { info: what };
  const found = project.splice_instances.find((s) => s.id === e.load_from_splice_id);
  const splice = found ? spliceName(found) : `SP${e.load_from_splice_id}`;
  const from = e.load_split
    ? `its share of what ${splice} feeds, split by resistance with the other wires feeding it in parallel`
    : `what ${splice} feeds, added up`;
  return { placeholder: e.load_a.toFixed(1), info: `${what} Empty, it's ${e.load_a.toFixed(1)} A: ${from}. A value set here wins.` };
}

/** Protección que le llega de su circuito: el valor, en gris en el campo vacío, y de dónde sale. */
function wireProtectionHint(electrical: ElectricalReport | null, wireId: number): { placeholder?: string; info: string } {
  const what = "The PDM channel or fuse that feeds it (A): the wire and its contacts have to stand it.";
  const e = electrical?.wires.find((x) => x.wire_id === wireId);
  if (e?.protection_a == null || !e.protection_from_circuit) return { info: what };
  return { placeholder: e.protection_a.toFixed(1), info: `${what} Empty, it's ${e.protection_a.toFixed(1)} A: the largest protection of its circuit.` };
}

/** Por qué no hay capacidad para un cable (`calc/capacity.rs`). */
const CAPACITY_LIMIT_TEXT: Record<NonNullable<WireElectrical["capacity_limit"]>, string> = {
  no_library_data: "no free-air current or max. temperature in the library",
  too_hot: "the harness ambient is at or above its max. temperature",
  beyond_curves: "less than 30 °C above the harness ambient: out of the derating curves",
  no_route: "no route yet, so no bundle to work out its capacity",
};

/** Dónde tiene el cable su capacidad: "in S3 (21 wires, 4 with current) at 70 °C", o "in 40 mm of S1 (…)" si un splice parte el tramo. */
function bundleText(bundle: WireElectrical["bundle"], ambientC: number): string {
  if (!bundle || bundle.segment_id === null) return `on its own at ${ambientC} °C`;
  const piece = bundle.piece_mm === null ? "" : `${bundle.piece_mm.toFixed(0)} mm of `;
  return `in ${piece}S${bundle.segment_id} (${bundle.wires} ${bundle.wires === 1 ? "wire" : "wires"}, ${bundle.loaded} with current) at ${ambientC} °C`;
}

/**
 * Lo que calcula el núcleo de la carga eléctrica de un cable: la capacidad de su
 * tipo de cable y la caída de tensión (la suya y desde la fuente del circuito).
 */
function WireElectricalInfo({ project, library, wireId, electrical }: { project: ProjectData; library: Library; wireId: number; electrical: ElectricalReport | null }) {
  const e = electrical?.wires.find((x) => x.wire_id === wireId);
  if (!e) return <span className="hint">…</span>;
  const wire = project.wire_instances.find((w) => w.id === wireId);
  const typeName = wire ? partLabel(library, wire.library_part_id) : "";
  const current = Math.max(e.load_a ?? 0, e.protection_a ?? 0);
  const limit = project.project.voltage_drop_limit_v;
  return (
    <div className="inspector-length">
      <span className={e.max_current_a !== null && current > e.max_current_a ? "over-limit" : undefined}>
        {e.max_current_a === null
          ? `${typeName}: ${CAPACITY_LIMIT_TEXT[e.capacity_limit ?? "no_route"]}`
          : `${typeName} takes ${formatAmps(e.max_current_a)} ${bundleText(e.bundle, project.project.ambient_temperature_c)}`}
      </span>
      {e.load_a !== null &&
        (e.drop_v === null ? (
          <span className="hint">No drop: {e.resistance_mohm_per_m === null ? "the wire type has no resistance in the library" : "no cut length yet"}.</span>
        ) : (
          <span>
            Drop {formatVolts(e.drop_v)} in this wire
            {e.circuit_drop_v !== null && (
              <>
                {" · "}
                <span className={e.circuit_drop_v > limit ? "over-limit" : undefined}>{formatVolts(e.circuit_drop_v)} from the source</span> (limit {formatVolts(limit)})
              </>
            )}
          </span>
        ))}
    </div>
  );
}

/** Diámetro del segmento (bundle y con coberturas) y el termo que sugiere el cálculo. */
function SegmentDiameter({ library, segmentId, report }: { library: Library; segmentId: number; report: CostReport | null }) {
  if (!report) return <span className="hint">…</span>;
  const info = report.segment_diameters.find((d) => d.segment_id === segmentId) ?? null;
  if (info === null) return <span className="hint">No wires in this segment.</span>;
  const suggested = info.covering_options.find((c) => c.fits);
  return (
    <div className="inspector-length">
      <span>Bundle Ø {info.bundle_diameter_mm.toFixed(1)} mm · final Ø {info.final_diameter_mm.toFixed(1)} mm</span>
      <span>Suggested heat-shrink: {suggested ? partLabel(library, suggested.library_part_id) : "none in library fits"}</span>
    </div>
  );
}

/** Dónde está un splice o componente: en un nodo, o sobre un segmento a X mm de uno de sus extremos (plan 4.2). */
function LocationFields({ project, item, nodeOptions, set }: {
  project: ProjectData;
  item: Placed;
  nodeOptions: { value: number; label: string }[];
  set: (patch: Partial<Placed>) => void;
}) {
  const onSegment = item.segment_id !== null;
  const seg = onSegment ? project.segments.find((x) => x.id === item.segment_id) : undefined;
  return (
    <>
      <Field label="Location">
        <Select
          value={onSegment ? "segment" : "node"}
          options={[{ value: "node", label: "At a node" }, { value: "segment", label: "On a segment" }]}
          onChange={(v) => {
            if (v === "node") set({ node_id: project.nodes[0]?.id ?? null, segment_id: null, offset_from_end_mm: null, offset_from_node_id: null });
            else if (v === "segment" && project.segments[0]) {
              const first = project.segments[0];
              set({ node_id: null, segment_id: first.id, offset_from_node_id: first.node_a_id, offset_from_end_mm: 0 });
            }
          }}
        />
      </Field>
      {!onSegment && (
        <Field label="Node"><Select value={item.node_id} options={nodeOptions} onChange={(v) => v !== null && set({ node_id: v })} /></Field>
      )}
      {onSegment && (
        <>
          <Field label="Segment">
            <Select
              value={item.segment_id}
              options={project.segments.map((x) => ({ value: x.id, label: `S${x.id} · ${x.node_a_id}–${x.node_b_id} · ${x.length_mm} mm` }))}
              onChange={(v) => {
                const next = project.segments.find((x) => x.id === v);
                if (next) set({ segment_id: next.id, offset_from_node_id: next.node_a_id });
              }}
            />
          </Field>
          <Field label="Distance">
            <NumberInput value={item.offset_from_end_mm} unit="mm" onCommit={(v) => v !== null && set({ offset_from_end_mm: v })} />
          </Field>
          {seg && (
            <Field label="From node">
              <Select
                value={item.offset_from_node_id}
                options={[seg.node_a_id, seg.node_b_id].map((id) => ({ value: id, label: `node ${id}` }))}
                onChange={(v) => v !== null && set({ offset_from_node_id: v })}
              />
            </Field>
          )}
        </>
      )}
    </>
  );
}

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Los problemas de Checks: se muestran los de lo seleccionado. */
  findings: Finding[];
  /** Costos de la revisión actual, o null mientras se calculan. */
  report: CostReport | null;
  /** Carga eléctrica de la revisión actual, o null mientras se calcula. */
  electrical: ElectricalReport | null;
  /** Revisión del proyecto en el backend: el recorrido del cable se rehace cuando cambia. */
  projectRevision: number;
}

export default function Inspector({ project, setProject, library, selection, onSelect, findings, report, electrical, projectRevision }: Props) {
  if (!project || !selection) {
    return (
      <div className="inspector-panel">
        <div className="tree-panel-title">Inspector</div>
        <p className="hint">Select a row in a table, or an item in the tree or a diagram, to see and edit it here.</p>
        {project && (
          <button className="inspector-harness-button" onClick={() => onSelect({ kind: "project", id: 0 })}>
            Harness data: name, code, margins…
          </button>
        )}
      </div>
    );
  }

  const nodeOptions = project.nodes.map((n) => ({ value: n.id, label: nodeLabel(project, n) }));

  let title = "";
  let fields: ReactNode = null;

  if (selection.kind === "project") {
    const p = project.project;
    const set = (patch: Partial<typeof p>) => setProject({ ...project, project: { ...p, ...patch } });
    const categories = [...new Set(library.parts.map((x) => x.category))].sort();
    title = "Harness";
    fields = (
      <>
        <Field label="Name"><TextInput value={p.name} onChange={(v) => set({ name: v })} placeholder="e.g. Cableado Motor" /></Field>
        <Field label="Code"><TextInput value={p.harness_code} onChange={(v) => set({ harness_code: v })} placeholder="e.g. MOT-01" /></Field>
        <Field label="Client"><TextInput value={p.client ?? ""} onChange={(v) => set({ client: v || null })} /></Field>
        <Field label="Revision"><TextInput value={p.revision ?? ""} onChange={(v) => set({ revision: v || null })} /></Field>
        <Field label="Main connector">
          <Select
            value={p.main_connector_instance_id}
            empty="—"
            options={project.connector_instances.map((c) => ({ value: c.id, label: connectorName(c) }))}
            onChange={(v) => set({ main_connector_instance_id: v })}
          />
        </Field>
        <Field label="Cut margin"><NumberInput value={p.default_cut_margin_pct} unit="%" onCommit={(v) => v !== null && set({ default_cut_margin_pct: v })} /></Field>
        <Field label="Twist pitch"><NumberInput value={p.default_twist_pitch_factor} unit="× bundle Ø" onCommit={(v) => v !== null && set({ default_twist_pitch_factor: v })} /></Field>
        <Field label="Fill factor"><NumberInput value={p.fill_factor} onCommit={(v) => v !== null && v > 0 && v <= 1 && set({ fill_factor: v })} /></Field>
        <Field label="Labor"><NumberInput value={p.labor_hours} unit="h" onCommit={(v) => v !== null && set({ labor_hours: v })} /></Field>
        <Field label="Labor rate"><NumberInput value={p.labor_rate_usd} unit="USD/h" onCommit={(v) => v !== null && set({ labor_rate_usd: v })} /></Field>
        <Field label="Markup"><NumberInput value={p.markup_pct} unit="%" onCommit={(v) => v !== null && set({ markup_pct: v })} /></Field>
        <Field label="Max. voltage drop">
          <NumberInput value={p.voltage_drop_limit_v} positive unit="V" onCommit={(v) => v !== null && set({ voltage_drop_limit_v: v })} />
          <span className="hint">From the source to each load. 0.5 V is what FAA AC 43.13-1B allows on 14 V with a continuous load.</span>
        </Field>
        <Field label="Ambient">
          <NumberInput value={p.ambient_temperature_c} min={-40} unit="°C" onCommit={(v) => v !== null && set({ ambient_temperature_c: v })} />
          <span className="hint">Air around the harness in use, for the capacity of its wires. 70 °C is what FAA AC 43.13-1B assumes; raise it for a harness that runs hotter.</span>
        </Field>
        <Field label="Materials cost">
          <Select
            value={p.cost_on_purchased ? "purchased" : "used"}
            options={[{ value: "used", label: "On what is used" }, { value: "purchased", label: "On what is bought (full packs)" }]}
            onChange={(v) => set({ cost_on_purchased: v === "purchased" })}
          />
        </Field>
        {categories.map((cat) => (
          <Field key={cat} label={`Spare · ${cat}`}>
            <NumberInput
              value={p.spare_pcts[cat] ?? null}
              nullable
              unit="%"
              placeholder="0"
              onCommit={(v) => {
                const { [cat]: _, ...rest } = p.spare_pcts;
                set({ spare_pcts: v ? { ...rest, [cat]: v } : rest });
              }}
            />
          </Field>
        ))}
      </>
    );
  } else if (selection.kind === "node") {
    const node = project.nodes.find((n) => n.id === selection.id);
    if (node) {
      const set = (patch: Partial<Node>) => setProject(patchItem(project, "nodes", node.id, patch));
      title = `Node ${node.id}`;
      fields = (
        <>
          <Field label="Kind">
            <Select value={node.kind} options={NODE_KINDS.map((k) => ({ value: k, label: NODE_KIND_LABELS[k] }))} onChange={(v) => v && set({ kind: v })} />
          </Field>
          {node.kind === "ground_point" && (() => {
            // La masa (G1, con su ojal) vive en el nodo: se crea o se abre desde acá.
            const ground = project.ground_points.find((g) => g.node_id === node.id);
            return (
              <Field label="Ground point">
                {ground ? (
                  <button className="link-button" onClick={() => onSelect({ kind: "ground", id: ground.id })}>
                    Edit {groundName(ground)} (ring lug, name)
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      const id = nextId(project.ground_points.map((g) => g.id));
                      setProject({ ...project, ground_points: [...project.ground_points, { id, short_id: `G${id}`, name: "", terminal_library_part_id: null, node_id: node.id }] });
                      onSelect({ kind: "ground", id });
                    }}
                  >
                    + Create the ground point here
                  </button>
                )}
              </Field>
            );
          })()}
          <Field label="Termination">
            <Select
              value={node.termination}
              empty="—"
              options={NODE_TERMINATIONS.map((t) => ({ value: t, label: NODE_TERMINATION_LABELS[t] }))}
              onChange={(v) => set({ termination: v, termination_library_part_id: null, termination_segment_ids: [] })}
            />
          </Field>
          {node.termination === "boot_straight" && (
            <>
              <Field label="Boot">
                <PartSelect
                  className="inspector-input inspector-input-wide"
                  library={library}
                  defs={library.accessory_defs.filter((a) => a.orientation === "straight")}
                  value={node.termination_library_part_id}
                  empty="—"
                  onChange={(v) => set({ termination_library_part_id: v })}
                />
              </Field>
              {/* La punta chica aprieta los tramos marcados, juntos; los demás salen por la boca grande, del lado con más cables. */}
              <Field label="Cable side (small end)">
                {project.segments
                  .filter((s) => s.node_a_id === node.id || s.node_b_id === node.id)
                  .map((s) => {
                    const other = project.nodes.find((n) => n.id === (s.node_a_id === node.id ? s.node_b_id : s.node_a_id));
                    const on = node.termination_segment_ids.includes(s.id);
                    return (
                      <label key={s.id} className="inspector-check">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => set({ termination_segment_ids: on ? node.termination_segment_ids.filter((id) => id !== s.id) : [...node.termination_segment_ids, s.id].sort((a, b) => a - b) })}
                        />{" "}
                        S{s.id} → {other ? nodeLabel(project, other) : "?"}
                      </label>
                    );
                  })}
              </Field>
            </>
          )}
          {node.termination === "t_mold" && (
            <Field label="T-mold">
              <PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.t_mold_defs} value={node.termination_library_part_id} empty="—" onChange={(v) => set({ termination_library_part_id: v })} />
            </Field>
          )}
          {node.termination === "adhesive_heatshrink" && (
            <>
              <Field label="Covering">
                <PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.covering_defs} value={node.termination_library_part_id} empty="—" onChange={(v) => set({ termination_library_part_id: v })} />
              </Field>
              {/* Va sobre los termos que llegan al breakout: solo suma al BOM y al costo. */}
              <Field label="Piece length">
                <NumberInput value={node.adhesive_heatshrink_length_mm} nullable unit="mm" info="Length of the adhesive heat-shrink piece over the breakout. It goes over the coverings that reach it, so it only counts for the BOM and the cost." onCommit={(v) => set({ adhesive_heatshrink_length_mm: v })} />
              </Field>
            </>
          )}
        </>
      );
    }
  } else if (selection.kind === "segment") {
    const seg = project.segments.find((s) => s.id === selection.id);
    if (seg) {
      const set = (patch: Partial<typeof seg>) => setProject(patchItem(project, "segments", seg.id, patch));
      title = `Segment S${seg.id}`;
      fields = (
        <>
          <Field label="From">
            <Select value={seg.node_a_id} options={nodeOptions} onChange={(v) => v !== null && set({ node_a_id: v })} />
          </Field>
          <Field label="To">
            <Select value={seg.node_b_id} options={nodeOptions} onChange={(v) => v !== null && set({ node_b_id: v })} />
          </Field>
          <Field label="Length">
            <NumberInput value={seg.length_mm} min={1} unit="mm" onCommit={(v) => v !== null && set({ length_mm: v })} />
          </Field>
          <Field label="Diameter"><SegmentDiameter library={library} segmentId={seg.id} report={report} /></Field>
          <Field label="Twist pitch">
            <NumberInput value={seg.twist_pitch_mm} nullable min={1} unit="mm" placeholder="default" info="Empty: the project's twist pitch, a multiple of the bundle diameter." onCommit={(v) => set({ twist_pitch_mm: v })} />
          </Field>
          <Field label="Covering">
            <PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.covering_defs} value={seg.covering_library_part_id} empty="—" onChange={(v) => set({ covering_library_part_id: v })} />
          </Field>
          {/* Hacia atrás = vuelve hacia el conector principal, al lado del tramo que llega (diagrama y hoja de armado). */}
          <Field label="Leaves its breakout">
            <Select
              value={seg.leaves_backward ? "backward" : "forward"}
              options={[
                { value: "forward", label: "Forward" },
                { value: "backward", label: "Backward (toward the main connector)" },
              ]}
              onChange={(v) => setProject(setLeavesBackward(project, seg.id, v === "backward"))}
            />
          </Field>
        </>
      );
    }
  } else if (selection.kind === "connector") {
    const c = project.connector_instances.find((x) => x.id === selection.id);
    if (c) {
      const set = (patch: Partial<ConnectorInstance>) => setProject(patchItem(project, "connector_instances", c.id, patch));
      const isBoot = c.termination === "boot_straight" || c.termination === "boot_90";
      title = connectorName(c) || "Connector";
      fields = (
        <>
          <ConnectorViews library={library} partId={c.library_part_id} used={usedCavities(project, c)} />
          <Field label="ID"><TextInput value={c.short_id} onChange={(v) => set({ short_id: v })} placeholder="X1" /></Field>
          <Field label="Name"><TextInput value={c.name} onChange={(v) => set({ name: v })} placeholder="descriptive name (label)" /></Field>
          <Field label="Part">
            <ConnectorPartSelect
              className="inspector-input inspector-input-wide"
              library={library}
              partId={c.library_part_id}
              deviceConnectorId={c.device_connector_id}
              onChange={(choice) => setProject(changeConnectorPart(project, library, c.id, choice.partId, choice.deviceConnectorId))}
            />
          </Field>
          <Field label="Node"><Select value={c.node_id} options={nodeOptions} onChange={(v) => v !== null && set({ node_id: v })} /></Field>
          <Field label="Status">
            <Select value={c.status} options={[{ value: "complete", label: "Complete" }, { value: "pending", label: "Pending" }]} onChange={(v) => v && set({ status: v as ConnectorInstance["status"] })} />
          </Field>
          <Field label="Termination">
            <Select
              value={c.termination}
              empty="—"
              options={Object.entries(CONNECTOR_TERMINATIONS).map(([value, label]) => ({ value, label }))}
              onChange={(v) => set({ termination: v, termination_library_part_id: null })}
            />
          </Field>
          {isBoot && (
            <Field label="Boot">
              <PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.accessory_defs} value={c.termination_library_part_id} empty="—" onChange={(v) => set({ termination_library_part_id: v })} />
            </Field>
          )}
          {c.termination === "adhesive_heatshrink" && (
            <Field label="Covering">
              <PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.covering_defs} value={c.termination_library_part_id} empty="—" onChange={(v) => set({ termination_library_part_id: v })} />
            </Field>
          )}
          <Field label="Interconnect">
            <label className="inspector-check">
              <input type="checkbox" checked={c.is_interconnect} onChange={(e) => set({ is_interconnect: e.currentTarget.checked })} /> between harnesses
            </label>
          </Field>
          {c.is_interconnect && (
            <Field label="Mates with"><TextInput value={c.mates_with ?? ""} onChange={(v) => set({ mates_with: v || null })} placeholder="other harness / connector" /></Field>
          )}
          <Field label="Hidden">
            <HiddenField hidden={c.hidden} kind="connector" isMain={c.id === project.project.main_connector_instance_id} onChange={(hidden) => set({ hidden })} bare />
          </Field>
          <p className="hint inspector-hint">Its pinout (wires per pin) and external references: Connectors tab.</p>
        </>
      );
    }
  } else if (selection.kind === "ground") {
    const g = project.ground_points.find((x) => x.id === selection.id);
    if (g) {
      const set = (patch: Partial<typeof g>) => setProject(patchItem(project, "ground_points", g.id, patch));
      // Los terminales (ojales, AMP 6.3…) se cargan como conectores de una sola cavidad (plan 4.1).
      const terminals = library.connector_defs.filter((d) => d.cavities.length === 1);
      title = groundName(g) || "Ground";
      fields = (
        <>
          <Field label="ID"><TextInput value={g.short_id} onChange={(v) => set({ short_id: v })} placeholder="G1" /></Field>
          <Field label="Name"><TextInput value={g.name} onChange={(v) => set({ name: v })} placeholder="e.g. Chassis ground" /></Field>
          <Field label="Node"><Select value={g.node_id} options={nodeOptions} onChange={(v) => v !== null && set({ node_id: v })} /></Field>
          <Field label="Terminal (ring lug)">
            <PartSelect className="inspector-input inspector-input-wide" library={library} defs={terminals} value={g.terminal_library_part_id} empty="—" onChange={(v) => set({ terminal_library_part_id: v })} />
            {terminals.length === 0 && (
              <span className="hint">No ring lugs in the library yet: add one in Library → Connectors with a single cavity.</span>
            )}
          </Field>
        </>
      );
    }
  } else if (selection.kind === "splice") {
    const s = project.splice_instances.find((x) => x.id === selection.id);
    if (s) {
      const set = (patch: Partial<SpliceInstance>) => setProject(patchItem(project, "splice_instances", s.id, patch));
      title = spliceName(s) || "Splice";
      fields = (
        <>
          <Field label="ID"><TextInput value={s.short_id} onChange={(v) => set({ short_id: v })} placeholder="SP1" /></Field>
          <Field label="Name"><TextInput value={s.name} onChange={(v) => set({ name: v })} placeholder="e.g. Coils pin 2" /></Field>
          <Field label="Part"><PartSelect className="inspector-input inspector-input-wide" library={library} defs={library.splice_defs} value={s.library_part_id} onChange={(v) => v !== null && set({ library_part_id: v })} /></Field>
          <LocationFields project={project} item={s} nodeOptions={nodeOptions} set={set} />
          <Field label="Hidden">
            <HiddenField hidden={s.hidden} kind="splice" onChange={(hidden) => set({ hidden })} bare />
          </Field>
        </>
      );
    }
  } else if (selection.kind === "component") {
    const c = project.component_instances.find((x) => x.id === selection.id);
    if (c) {
      const set = (patch: Partial<ComponentInstance>) => setProject(patchItem(project, "component_instances", c.id, patch));
      title = componentName(c) || "Component";
      fields = (
        <>
          <Field label="ID"><TextInput value={c.short_id} onChange={(v) => set({ short_id: v })} placeholder="R1" /></Field>
          <Field label="Name"><TextInput value={c.name} onChange={(v) => set({ name: v })} placeholder="e.g. CAN termination 100 Ω" /></Field>
          <Field label="Part">
            <PartSelect
              className="inspector-input inspector-input-wide"
              library={library}
              defs={library.component_defs}
              detail={(d) => [d.component_type, d.value].filter(Boolean).join(" · ")}
              value={c.library_part_id}
              onChange={(v) => v !== null && set({ library_part_id: v })}
            />
          </Field>
          <LocationFields project={project} item={c} nodeOptions={nodeOptions} set={set} />
        </>
      );
    }
  } else if (selection.kind === "wire") {
    const w = project.wire_instances.find((x) => x.id === selection.id);
    if (w) {
      const set = (patch: Partial<typeof w>) => setProject(patchItem(project, "wire_instances", w.id, patch));
      // Cambiar una punta con la otra en una vía: la misma regla que "Goes to"
      // en el pinout (si el destino tiene un cable que espera, se usa ese).
      const setEnd = (side: "end_a" | "end_b", end: WireEnd) => {
        const fixed = side === "end_a" ? w.end_b : w.end_a;
        if (fixed.kind !== "cavity" || fixed.cavity_assignment_id === null) return set({ [side]: end });
        const done = connectFromPin(project, library, null, fixed.cavity_assignment_id, w.id, end);
        if (typeof done === "string") return;
        setProject(done.project);
        if (done.wireId !== w.id) onSelect({ kind: "wire", id: done.wireId });
      };
      title = w.short_id || "Wire";
      fields = (
        <>
          <Field label="ID"><TextInput value={w.short_id} onChange={(v) => set({ short_id: v })} placeholder="W001" /></Field>
          <Field label="Name"><TextInput value={w.specific_name ?? ""} onChange={(v) => set({ specific_name: v || null })} placeholder="e.g. Brake Press Rear" /></Field>
          <Field label="Category">
            <Select
              value={w.signal_type_id}
              empty="—"
              options={library.signal_types.map((st) => ({ value: st.id, label: st.name }))}
              onChange={(v) => set(wireCategoryPatch(library, w, v))}
            />
          </Field>
          <Field label="Color">
            <span className="inspector-input-row">
              <span className="swatch" style={{ background: swatchBackground(w.color) }} />
              <TextInput value={w.color ?? ""} onChange={(v) => set({ color: v || null })} placeholder="e.g. violet" />
            </span>
          </Field>
          <Field label="Wire">
            <PartSelect
              className="inspector-input inspector-input-wide"
              library={library}
              defs={library.wire_defs}
              detail={(wd) => wd.gauge}
              value={w.library_part_id}
              onChange={(v) => v !== null && setProject(setWireType(project, w.id, v))}
            />
          </Field>
          {/* Conductor de un cable comprado (par trenzado, multipolar): se corta y se compra una vez. */}
          <Field label="Bought cable">
            <Select<number | "new">
              value={w.cable_instance_id}
              empty="—"
              options={[
                ...project.cable_instances.map((c) => ({ value: c.id, label: `${c.short_id} · ${partLabel(library, c.library_part_id)}` })),
                { value: "new", label: `+ New ${nextCableShortId(project.cable_instances)} of this wire type` },
              ]}
              onChange={(v) => setProject(setWireCable(project, w.id, v))}
            />
            {w.cable_instance_id !== null && (library.wire_defs.find((d) => d.part_id === w.library_part_id)?.conductors.length ?? 0) < 2 && (
              <span className="hint">This wire type has no conductors: set them in Library → Wires.</span>
            )}
          </Field>
          <Field label="From"><EndEditor end={w.end_a} project={project} onChange={(end) => setEnd("end_a", end)} /></Field>
          <Field label="To"><EndEditor end={w.end_b} project={project} onChange={(end) => setEnd("end_b", end)} /></Field>
          <Field label="Length"><WireLength wire={w} report={report} projectRevision={projectRevision} /></Field>
          <Field label="Cut length by hand">
            <NumberInput value={w.manual_length_mm} nullable unit="mm" placeholder="auto" info="Empty: the cut length from the route. A length set here is the cut length as it is: no margin, and it works even without a route." onCommit={(v) => set({ manual_length_mm: v })} />
          </Field>
          <Field label="Cut margin">
            <NumberInput value={w.manual_cut_margin_pct} nullable unit="%" placeholder="default" info="Empty: the margin of its wire type or, without one, the project's." onCommit={(v) => set({ manual_cut_margin_pct: v })} />
          </Field>
          <Field label="Load">
            <NumberInput value={w.load_current_a} nullable unit="A" {...wireLoadHint(project, electrical, w.id)} onCommit={(v) => set({ load_current_a: v })} />
          </Field>
          <Field label="Protection">
            <NumberInput value={w.protection_current_a} nullable positive unit="A" {...wireProtectionHint(electrical, w.id)} onCommit={(v) => set({ protection_current_a: v })} />
          </Field>
          <Field label="Source"><WireSource project={project} wire={w} setProject={setProject} /></Field>
          <Field label="Electrical"><WireElectricalInfo project={project} library={library} wireId={w.id} electrical={electrical} /></Field>
          <Field label="Twist group">
            <Select
              value={project.twist_groups.find((g) => g.wire_instance_ids.includes(w.id))?.id ?? null}
              empty="—"
              options={project.twist_groups.map((g) => ({ value: g.id, label: g.name }))}
              onChange={(v) =>
                setProject({
                  ...project,
                  twist_groups: project.twist_groups.map((g) => ({
                    ...g,
                    wire_instance_ids: g.id === v ? [...g.wire_instance_ids.filter((id) => id !== w.id), w.id] : g.wire_instance_ids.filter((id) => id !== w.id),
                  })),
                })
              }
            />
          </Field>
          <Field label="Label"><TextInput value={w.label ?? ""} onChange={(v) => set({ label: v || null })} placeholder="optional wire label" /></Field>
        </>
      );
    }
  }

  if (!title) {
    return (
      <div className="inspector-panel">
        <div className="tree-panel-title">Inspector</div>
        <p className="hint">Selected item no longer exists.</p>
      </div>
    );
  }

  const issues = findings.filter((f) => f.target?.kind === selection.kind && f.target.id === selection.id);
  return (
    <div className="inspector-panel">
      <div className="inspector-header">{title}</div>
      <div className="inspector-body">
        {fields}
        {issues.length > 0 && (
          <ul className="findings inspector-findings">
            {/* Los aceptados en el arnés, atenuados y con su nota: que se sepa por qué no cuentan. */}
            {issues.map((f, i) => (
              <li key={i} className={`finding ${f.accepted == null ? `finding-${f.severity}` : "finding-accepted"}`}>
                <span className="finding-text">
                  {f.message}
                  {f.accepted != null && <span className="finding-note">Accepted{f.accepted ? `: ${f.accepted}` : ""}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
