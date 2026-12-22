import { useEffect, useState } from "react";
import type { ConnectorInstance, ProjectData, Selection, WireInstance } from "../model/project";
import type { CostReport, GaugeFacts, PinDestinations } from "../model/calc";
import { partLabel, partNameAndNumber, type Library } from "../model/library";
import { PartSelect } from "../components/PartSelect";
import { HiddenField } from "../components/HiddenField";
import { TrashIcon } from "../components/icons";
import {
  BLANK_END,
  cavitiesFromDef,
  changeConnectorPart,
  duplicateConnector,
  freeConnectorNode,
  nextId,
  patchItem,
  wiresAtCavity,
} from "../logic/projectEdit";
import { ConnectorPartSelect } from "../components/ConnectorPartSelect";
import { ConnectorPinout } from "../components/ConnectorPinout";
import { PasteConnectorPinout } from "../components/PasteConnectorPinout";
import { connectorName } from "../logic/names";

/**
 * Conectores con su pinout: la lista a la izquierda y, del elegido, sus datos y
 * una fila por vía para cargar a qué va cada pin (función, destino, cable,
 * color). Un pin puede tener varios cables (sub-filas). El largo sale del
 * recorrido; el detalle del cable (recorrido, largo a mano, trenzado) está en
 * el Inspector al tocar la fila.
 */

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Costos de la revisión actual (largos de corte), o null mientras se calculan. */
  report: CostReport | null;
  /** "Termina en" de cada vía con cable (por id de vía), calculado por el núcleo. */
  destinations: Map<number, PinDestinations>;
  /** Calibres ya interpretados por el núcleo, para el tipo de un cable nuevo. */
  gauges: GaugeFacts | null;
  /** Ir a otra pestaña. */
  onOpen: (tab: "Library") => void;
}

export default function Connectors({ project, setProject, library, selection, onSelect, report, destinations, gauges, onOpen }: Props) {
  const [search, setSearch] = useState("");
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Un conector elegido en el árbol, el diagrama o Checks se abre acá.
  useEffect(() => {
    if (selection?.kind === "connector") setCurrentId(selection.id);
  }, [selection]);


  if (!project) return <p>Open or load a project first (Topology tab).</p>;

  const connector = project.connector_instances.find((c) => c.id === currentId) ?? project.connector_instances[0] ?? null;
  const visible = project.connector_instances.filter((c) =>
    [c.short_id, c.name, partNameAndNumber(library, c.library_part_id)].join(" ").toLowerCase().includes(search.toLowerCase()),
  );

  function apply(result: ProjectData | string) {
    if (typeof result === "string") setNotice(result);
    else {
      setNotice(null);
      setProject(result);
    }
  }

  function pick(c: ConnectorInstance) {
    setCurrentId(c.id);
    onSelect({ kind: "connector", id: c.id });
  }

  function add() {
    if (!project) return;
    const def = library.connector_defs[0];
    if (!def) {
      setNotice("Add at least one connector in Library → Connectors first.");
      return;
    }
    const id = nextId(project.connector_instances.map((c) => c.id));
    const { nodes, nodeId } = freeConnectorNode(project);
    const created: ConnectorInstance = {
      id,
      short_id: `X${id}`,
      name: "",
      library_part_id: def.part_id,
      device_connector_id: null,
      node_id: nodeId,
      termination: null,
      termination_library_part_id: null,
      backshell_library_part_id: null,
      status: "pending",
      is_interconnect: false,
      mates_with: null,
      hidden: false,
      cavities: cavitiesFromDef(project, def.part_id, library),
    };
    setProject({ ...project, nodes, connector_instances: [...project.connector_instances, created] });
    setCurrentId(id);
  }

  function duplicate(c: ConnectorInstance) {
    if (!project) return;
    const result = duplicateConnector(project, c.id);
    if (!result) return;
    setProject(result.project);
    setCurrentId(result.id);
    const copy = result.project.connector_instances.find((x) => x.id === result.id)!;
    setNotice(`${connectorName(copy)} is a copy of ${connectorName(c)}: wires to splices and grounds kept; wires to other connectors' pins left without a destination. Place it in the topology (Node).`);
  }

  // Borrar un conector deja sus cables con ese extremo sin destino (siguen en Wires, incompletos).
  function remove(c: ConnectorInstance) {
    if (!project) return;
    const gone = new Set(c.cavities.map((cav) => cav.id));
    const loose = (end: WireInstance["end_a"]) => (end.kind === "cavity" && end.cavity_assignment_id != null && gone.has(end.cavity_assignment_id) ? BLANK_END : end);
    setProject({
      ...project,
      connector_instances: project.connector_instances.filter((x) => x.id !== c.id),
      wire_instances: project.wire_instances.map((w) => ({ ...w, end_a: loose(w.end_a), end_b: loose(w.end_b) })),
    });
    setCurrentId(null);
  }

  const usedCount = (c: ConnectorInstance) => c.cavities.filter((cav) => wiresAtCavity(project, cav.id).length > 0).length;

  return (
    <div className="cn-layout">
      <aside className="cn-list">
        <div className="cn-list-search">
          <input type="search" value={search} onChange={(e) => setSearch(e.currentTarget.value)} placeholder="Search connectors" aria-label="Search connectors" />
        </div>
        <div className="cn-list-rows">
          {visible.map((c) => {
            const used = usedCount(c);
            return (
              <button key={c.id} className={["cn-list-row", c.id === connector?.id && "selected", c.hidden && "hidden-part"].filter(Boolean).join(" ")} onClick={() => pick(c)}>
                <span className="cn-list-name">
                  {c.name.trim() || <span className="hint">(no name)</span>} <span className="cn-id">{c.short_id}</span>
                </span>
                <span className={c.status === "pending" && !c.hidden ? "cn-count pending" : "cn-count"} title={c.hidden ? "Hidden: not in this version of the harness" : `${used} of ${c.cavities.length} pins used`}>
                  {c.hidden ? "hidden" : c.status === "pending" ? "pending" : `${used}/${c.cavities.length}`}
                </span>
                <span className="cn-list-part">{partLabel(library, c.library_part_id)}</span>
              </button>
            );
          })}
        </div>
        <div className="cn-list-footer">
          <button className="button-ghost-accent" onClick={add}>+ New connector</button>
        </div>
      </aside>

      {connector ? (
        <ConnectorEditor
          key={connector.id}
          project={project}
          library={library}
          connector={connector}
          report={report}
          destinations={destinations}
          gauges={gauges}
          selection={selection}
          onSelect={onSelect}
          setProject={setProject}
          apply={apply}
          onDelete={() => remove(connector)}
          onDuplicate={() => duplicate(connector)}
          notice={notice}
          say={setNotice}
          onOpenLibrary={() => onOpen("Library")}
        />
      ) : (
        <div className="cn-main">
          <p className="hint">No connectors yet. Use “+ New connector”.</p>
          {notice && <p className="diagram-notice">{notice}</p>}
        </div>
      )}
    </div>
  );
}

function ConnectorEditor({ project, library, connector: c, report, destinations, gauges, selection, onSelect, setProject, apply, onDelete, onDuplicate, notice, say, onOpenLibrary }: {
  project: ProjectData;
  library: Library;
  connector: ConnectorInstance;
  report: CostReport | null;
  destinations: Map<number, PinDestinations>;
  gauges: GaugeFacts | null;
  selection: Selection;
  onSelect: (s: Selection) => void;
  setProject: (p: ProjectData) => void;
  apply: (r: ProjectData | string) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  notice: string | null;
  /** Un aviso arriba del pinout (ej. lo que hizo un pegado). */
  say: (message: string) => void;
  onOpenLibrary: () => void;
}) {
  const [pasting, setPasting] = useState(false);
  const def = library.connector_defs.find((d) => d.part_id === c.library_part_id);
  const set = (patch: Partial<ConnectorInstance>) => setProject(patchItem(project, "connector_instances", c.id, patch));

  return (
    <div className="cn-main">
      <section className="cn-header">
        <label className="cn-field cn-field-id">
          <span className="field-label">ID</span>
          <input value={c.short_id} onChange={(e) => set({ short_id: e.currentTarget.value })} />
        </label>
        <label className="cn-field cn-field-grow">
          <span className="field-label">Name (label)</span>
          <input value={c.name} onChange={(e) => set({ name: e.currentTarget.value })} placeholder="e.g. Fuel pump" />
        </label>
        <label className="cn-field cn-field-grow">
          <span className="field-label">Part</span>
          <ConnectorPartSelect
            library={library}
            partId={c.library_part_id}
            deviceConnectorId={c.device_connector_id}
            onChange={(choice) => setProject(changeConnectorPart(project, library, c.id, choice.partId, choice.deviceConnectorId))}
          />
        </label>
        <label className="cn-field">
          <span className="field-label">Node</span>
          <select value={c.node_id} onChange={(e) => set({ node_id: Number(e.currentTarget.value) })}>
            {project.nodes.map((n) => <option key={n.id} value={n.id}>node {n.id}</option>)}
          </select>
        </label>
        <label className="cn-field">
          <span className="field-label">Status</span>
          <select value={c.status} onChange={(e) => set({ status: e.currentTarget.value as ConnectorInstance["status"] })}>
            <option value="complete">Complete</option>
            <option value="pending">Pending</option>
          </select>
        </label>
        <label className="cn-field">
          <span className="field-label">Termination</span>
          <select value={c.termination ?? ""} onChange={(e) => set({ termination: e.currentTarget.value || null, termination_library_part_id: null })}>
            <option value="">—</option>
            <option value="boot_straight">Straight boot</option>
            <option value="boot_90">90° boot</option>
            <option value="adhesive_heatshrink">Adhesive heat-shrink</option>
            <option value="none">None</option>
          </select>
        </label>
        {(c.termination === "boot_straight" || c.termination === "boot_90") && (
          <label className="cn-field">
            <span className="field-label">Boot</span>
            <PartSelect library={library} defs={library.accessory_defs} value={c.termination_library_part_id} empty="—" onChange={(id) => set({ termination_library_part_id: id })} />
          </label>
        )}
        {c.termination === "adhesive_heatshrink" && (
          <label className="cn-field">
            <span className="field-label">Covering</span>
            <PartSelect library={library} defs={library.covering_defs} value={c.termination_library_part_id} empty="—" onChange={(id) => set({ termination_library_part_id: id })} />
          </label>
        )}
        <div className="cn-field">
          <span className="field-label">Interconnect</span>
          <span className="cn-interconnect">
            <input type="checkbox" checked={c.is_interconnect} onChange={(e) => set({ is_interconnect: e.currentTarget.checked })} aria-label="Interconnect" />
            {c.is_interconnect && <input value={c.mates_with ?? ""} onChange={(e) => set({ mates_with: e.currentTarget.value || null })} placeholder="mates with…" />}
          </span>
        </div>
        <HiddenField hidden={c.hidden} kind="connector" isMain={c.id === project.project.main_connector_instance_id} onChange={(hidden) => set({ hidden })} />
        <button className="cn-duplicate" onClick={() => setPasting(!pasting)} aria-pressed={pasting} title="Paste this connector's pinout from an Excel or PDF table">Paste pinout…</button>
        <button className="cn-header-button" onClick={onDuplicate} title="New connector with the same part and pinout">Duplicate</button>
        <button className="icon-button cn-delete" onClick={onDelete} title="Delete connector" aria-label="Delete connector">
          <TrashIcon />
        </button>
      </section>

      {notice && <p className="diagram-notice">{notice}</p>}

      {pasting && (
        <PasteConnectorPinout
          project={project}
          library={library}
          gauges={gauges}
          connector={c}
          onCancel={() => setPasting(false)}
          onApply={(next, summary) => {
            setProject(next);
            say(summary);
            setPasting(false);
          }}
        />
      )}

      <ConnectorPinout
        project={project}
        library={library}
        connector={c}
        report={report}
        destinations={destinations}
        gauges={gauges}
        selection={selection}
        onSelect={onSelect}
        setProject={setProject}
        apply={apply}
        onOpenLibrary={onOpenLibrary}
      />
      <p className="hint cn-footnote">
        {def?.without_contacts ? (
          "No separate contacts or seal plugs: the wire goes straight to the part (Library)"
        ) : (
          <>
            Contact {def?.contact_part_id != null ? partLabel(library, def.contact_part_id) : "not set"} and seal plug{" "}
            {def?.seal_plug_part_id != null ? partLabel(library, def.seal_plug_part_id) : "not set"} from the part in the Library
          </>
        )}{" "}
        · Length = route through the
        segments + margin; click a row to see the route or set a length by hand (Inspector).
      </p>
    </div>
  );
}

