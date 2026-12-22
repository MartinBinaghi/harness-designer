import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Node, ProjectData, Segment, Selection } from "../model/project";
import type { RouteLeg } from "../model/calc";
import { NODE_KINDS, NODE_KIND_LABELS, NODE_TERMINATIONS, NODE_TERMINATION_LABELS, nodeChoices, nodeName } from "../logic/nodeLabels";
import { useBreakoutNumbers } from "../components/BreakoutNumbers";
import { DataTable, type Column } from "../components/DataTable";
import type { Library } from "../model/library";
import { PartSelect } from "../components/PartSelect";
import { buildTreeText } from "../logic/tree";
import { FolderIcon, TrashIcon } from "../components/icons";
import { NumberInput } from "../components/NumberInput";
import { fileName } from "../platform/fileDialogs";
import { folderOf } from "../platform/recentProjects";
import type { ProjectFile } from "../platform/useProjectFile";
import { deleteNode, deleteSegment, newNode, newSegment, nextId } from "../logic/projectEdit";

const SEGMENT_COLUMNS: Column[] = [
  { id: "id", label: "ID", width: 52 },
  { id: "from", label: "From", width: 170, min: 120, grow: 2 },
  { id: "to", label: "To", width: 170, min: 120, grow: 2 },
  { id: "length", label: "Length (mm)", width: 104, numeric: true },
  { id: "pitch", label: "Twist pitch", width: 98, numeric: true, title: "How far the bundle advances per turn (mm). Empty: the harness's, a multiple of the bundle diameter" },
  { id: "covering", label: "Covering", width: 150, min: 110, grow: 1 },
  { id: "actions", width: 44 },
];
const NODE_COLUMNS: Column[] = [
  { id: "id", label: "ID", width: 52 },
  { id: "name", label: "What is there", width: 170, min: 120, grow: 2 },
  { id: "kind", label: "Kind", width: 130, min: 110, grow: 1 },
  { id: "termination", label: "Termination", width: 150, min: 120, grow: 1 },
  { id: "part", label: "Part", width: 170, min: 110, grow: 2, title: "T-mold or straight boot" },
  { id: "actions", width: 44 },
];

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData | null) => void;
  file: ProjectFile;
  /** Manda cualquier edición pendiente al backend ya, sin esperar la pausa de tipeo. */
  flushProjectEdits: () => Promise<void>;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

export default function Topology({ project, setProject, file, flushProjectEdits, library, selection, onSelect }: Props) {
  // Por qué no se pudo borrar un nodo o un tramo.
  const [notice, setNotice] = useState("");
  const numbers = useBreakoutNumbers();

  const treeText = useMemo(() => {
    if (!project || project.nodes.length === 0) return "";
    const rootId = project.project.main_connector_instance_id
      ? project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id)?.node_id
      : undefined;
    return buildTreeText(project.nodes, project.segments, rootId ?? project.nodes[0].id, (id) => nodeName(project, id, numbers));
  }, [project, numbers]);

  function updateNode(id: number, patch: Partial<Node>) {
    if (!project) return;
    setProject({
      ...project,
      nodes: project.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });
  }

  function addNode() {
    if (!project) return;
    const id = nextId(project.nodes.map((n) => n.id));
    setProject({ ...project, nodes: [...project.nodes, newNode(id, "connector_end", null, null)] });
  }

  // Igual que en el diagrama: no se borra un nodo con algo ubicado ni un tramo
  // con un splice encima (quedarían referencias colgadas y no se podría guardar).
  function removeNode(id: number) {
    if (!project) return;
    const result = deleteNode(project, id);
    setNotice(typeof result === "string" ? result : "");
    if (typeof result !== "string") setProject(result);
  }

  function updateSegment(id: number, patch: Partial<Segment>) {
    if (!project) return;
    setProject({
      ...project,
      segments: project.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  }

  // El segmento nuevo cuelga un nodo suelto (sin segmentos) del conector
  // principal; si no hay ninguno suelto, crea uno. Nunca arma un lazo: después
  // se elige en "From" el nodo del que cuelga de verdad.
  function addSegment() {
    if (!project || project.nodes.length === 0) return;
    const connected = new Set(project.segments.flatMap((s) => [s.node_a_id, s.node_b_id]));
    const mainNode = project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id)?.node_id;
    const free = [...project.nodes].reverse().find((n) => !connected.has(n.id) && n.id !== mainNode && n.id !== project.nodes[0].id);
    const nodes = free ? project.nodes : [...project.nodes, newNode(nextId(project.nodes.map((n) => n.id)), "connector_end", null, null)];
    const to = free ?? nodes[nodes.length - 1];
    const from = mainNode ?? project.nodes[0].id;
    const id = nextId(project.segments.map((s) => s.id));
    setProject({
      ...project,
      nodes,
      segments: [...project.segments, newSegment(id, from, to.id)],
    });
  }

  function removeSegment(id: number) {
    if (!project) return;
    const result = deleteSegment(project, id);
    setNotice(typeof result === "string" ? result : "");
    if (typeof result !== "string") setProject(result);
  }

  const nodeOptions = project && nodeChoices(project, numbers).map((n) => <option key={n.id} value={n.id}>{n.label}</option>);

  return (
    <>
      <section className="toolbar">
        <span className="file-name" title={file.path || undefined}>{file.path ? fileName(file.path) : project ? "Not saved yet" : "No file"}</span>
        <button onClick={() => void file.newProject()}>New</button>
        <button className="icon-button" onClick={() => void file.openProject()} title="Open…" aria-label="Open project file">
          <FolderIcon />
        </button>
        {file.recent.length > 0 && (
          <select
            className="recent-select"
            value=""
            onChange={(e) => e.currentTarget.value && void file.openProject(e.currentTarget.value)}
            aria-label="Open a recent harness"
            title="Open a harness you used lately"
          >
            <option value="">Recent…</option>
            {file.recent.map((r) => (
              <option key={r.path} value={r.path} title={r.path}>{fileName(r.path)}</option>
            ))}
          </select>
        )}
        <button onClick={() => void file.save(true)} disabled={!project}>Save as…</button>
        <button onClick={() => void file.loadSample()}>Load sample</button>
        {(notice || file.status) && <span className="status">{notice || file.status}</span>}
      </section>

      {!project ? (
        <>
          <p>No project loaded. Open a file, start a new one or load the sample to get started. First time? The Manual tab explains it step by step.</p>
          {file.recent.length > 0 && (
            <section className="recent-projects">
              <h3>Recent harnesses</h3>
              <ul>
                {file.recent.map((r) => (
                  <li key={r.path}>
                    <button className="link-button" onClick={() => void file.openProject(r.path)}>{fileName(r.path)}</button>
                    <span className="hint">{folderOf(r.path)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <>
          <section>
            <h3>Segments</h3>
            <DataTable id="segments" columns={SEGMENT_COLUMNS}>
                {project.segments.map((segment) => (
                  <tr
                    key={segment.id}
                    className={`selectable-row${selection?.kind === "segment" && selection.id === segment.id ? " selected-row" : ""}`}
                    onClick={() => onSelect({ kind: "segment", id: segment.id })}
                  >
                    <td className="mono">S{segment.id}</td>
                    <td>
                      <select value={segment.node_a_id} onChange={(e) => updateSegment(segment.id, { node_a_id: Number(e.currentTarget.value) })}>
                        {nodeOptions}
                      </select>
                    </td>
                    <td>
                      <select value={segment.node_b_id} onChange={(e) => updateSegment(segment.id, { node_b_id: Number(e.currentTarget.value) })}>
                        {nodeOptions}
                      </select>
                    </td>
                    <td className="num">
                      <NumberInput value={segment.length_mm} min={1} onCommit={(v) => updateSegment(segment.id, { length_mm: v })} />
                    </td>
                    <td className="num">
                      <NumberInput nullable positive value={segment.twist_pitch_mm} placeholder="default" onCommit={(v) => updateSegment(segment.id, { twist_pitch_mm: v })} />
                    </td>
                    <td>
                      <PartSelect library={library} defs={library.covering_defs} value={segment.covering_library_part_id} empty="—" onChange={(id) => updateSegment(segment.id, { covering_library_part_id: id })} />
                    </td>
                    <td className="row-actions">
                      <button className="icon-button" onClick={() => removeSegment(segment.id)} title="Delete" aria-label="Delete segment">
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                ))}
            </DataTable>
            <button className="button-ghost-accent" onClick={addSegment} disabled={project.nodes.length === 0}>+ New segment</button>
          </section>

          <section>
            <h3>Nodes</h3>
            <DataTable id="nodes" columns={NODE_COLUMNS}>
                {project.nodes.map((node) => (
                  <tr
                    key={node.id}
                    className={`selectable-row${selection?.kind === "node" && selection.id === node.id ? " selected-row" : ""}`}
                    onClick={() => onSelect({ kind: "node", id: node.id })}
                  >
                    <td className="mono">{node.id}</td>
                    <td>{nodeName(project, node.id, numbers)}</td>
                    <td>
                      <select value={node.kind} onChange={(e) => updateNode(node.id, { kind: e.currentTarget.value as Node["kind"] })}>
                        {NODE_KINDS.map((k) => <option key={k} value={k}>{NODE_KIND_LABELS[k]}</option>)}
                      </select>
                    </td>
                    <td>
                      <select
                        value={node.termination ?? ""}
                        onChange={(e) =>
                          updateNode(node.id, {
                            termination: (e.currentTarget.value || null) as Node["termination"],
                            termination_library_part_id: null,
                            termination_segment_ids: [],
                          })
                        }
                      >
                        <option value="">—</option>
                        {NODE_TERMINATIONS.map((t) => <option key={t} value={t}>{NODE_TERMINATION_LABELS[t]}</option>)}
                      </select>
                    </td>
                    <td>
                      {node.termination === "t_mold" && (
                        <PartSelect library={library} defs={library.t_mold_defs} value={node.termination_library_part_id} empty="—" onChange={(id) => updateNode(node.id, { termination_library_part_id: id })} />
                      )}
                      {/* El tramo sobre el que va el boot se elige en el Inspector. */}
                      {node.termination === "boot_straight" && (
                        <PartSelect library={library} defs={library.accessory_defs.filter((a) => a.orientation === "straight")} value={node.termination_library_part_id} empty="—" onChange={(id) => updateNode(node.id, { termination_library_part_id: id })} />
                      )}
                    </td>
                    <td className="row-actions">
                      <button className="icon-button" onClick={() => removeNode(node.id)} title="Delete" aria-label="Delete node">
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                ))}
            </DataTable>
            <button className="button-ghost-accent" onClick={addNode}>+ New node</button>
          </section>

          <section>
            <h3>Tree</h3>
            <pre className="tree">{treeText}</pre>
          </section>

          <WireLookup key={file.opened} project={project} flushProjectEdits={flushProjectEdits} />
        </>
      )}
    </>
  );
}

/** El recorrido y la net de un cable elegido. */
function WireLookup({ project, flushProjectEdits }: { project: ProjectData; flushProjectEdits: () => Promise<void> }) {
  const [wireId, setWireId] = useState<number | null>(null);
  const [found, setFound] = useState<{ route: RouteLeg[] | null; net: number[] } | null>(null);

  async function look() {
    if (wireId === null) return;
    await flushProjectEdits(); // la consulta se hace sobre lo que tiene el backend
    const [route, net] = await Promise.all([invoke<RouteLeg[] | null>("wire_route", { wireId }), invoke<number[]>("wire_net", { wireId })]);
    setFound({ route, net });
  }

  return (
    <section>
      <h3>Wire lookup (route and net)</h3>
      <div className="toolbar">
        <select
          value={wireId ?? ""}
          onChange={(e) => {
            setWireId(e.currentTarget.value ? Number(e.currentTarget.value) : null);
            setFound(null);
          }}
        >
          <option value="">choose a wire…</option>
          {project.wire_instances.map((w) => (
            <option key={w.id} value={w.id}>{w.short_id}{w.specific_name ? ` · ${w.specific_name}` : ""}</option>
          ))}
        </select>
        <button onClick={() => void look()} disabled={wireId === null}>Look up</button>
      </div>
      {found && (
        <div className="query-result">
          <p>
            <strong>Route:</strong>{" "}
            {found.route === null
              ? "no resolvable physical location at one of its ends"
              : found.route.length === 0
                ? "same node at both ends (zero length)"
                : found.route.map((l) => `S${l.segment_id} (${(l.end_mm - l.start_mm).toFixed(0)}mm${l.straight ? ", straight" : ""})`).join(" → ")}
          </p>
          <p>
            <strong>Net:</strong> {found.net.map((id) => project.wire_instances.find((w) => w.id === id)?.short_id ?? `#${id}`).join(", ")}
          </p>
        </div>
      )}
    </section>
  );
}
