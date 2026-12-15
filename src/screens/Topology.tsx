import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Node, ProjectData, Segment, Selection } from "../model/project";
import type { RouteLeg } from "../model/calc";
import { NODE_KINDS, NODE_KIND_LABELS, NODE_TERMINATIONS, NODE_TERMINATION_LABELS } from "../logic/nodeLabels";
import { partLabel, type Library } from "../model/library";
import { buildTreeText } from "../logic/tree";
import { FolderIcon, SaveIcon, TrashIcon } from "../components/icons";
import { fileName, isChosenPath, pickFileToOpen, pickFileToSave } from "../platform/fileDialogs";
import { folderOf, recentProjects, type RecentProject } from "../platform/recentProjects";
import { deleteNode, deleteSegment, newNode, newSegment, nextId } from "../logic/projectEdit";

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData | null) => void;
  /** El backend ya tiene el proyecto nuevo (open_project/sample_project/new_project); esto solo refleja el espejo local. */
  loadProject: (p: ProjectData) => void;
  /** Descarta cualquier edición pendiente antes de reemplazar el documento entero. */
  cancelProjectEdits: () => void;
  /** Manda cualquier edición pendiente al backend ya, sin esperar la pausa de tipeo. */
  flushProjectEdits: () => Promise<void>;
  /** Pregunta si se descartan los cambios sin guardar; false = no seguir. */
  confirmDiscard: () => Promise<boolean>;
  /** Después de guardar: refresca el estado (cambios sin guardar). */
  afterSave: () => Promise<void>;
  filePath: string;
  setFilePath: (p: string) => void;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
}

export default function Topology({ project, setProject, loadProject, cancelProjectEdits, flushProjectEdits, confirmDiscard, afterSave, filePath, setFilePath, library, selection, onSelect }: Props) {
  const [status, setStatus] = useState("");
  const [selectedWireId, setSelectedWireId] = useState<number | null>(null);
  const [route, setRoute] = useState<RouteLeg[] | null>(null);
  const [net, setNet] = useState<number[] | null>(null);
  // Los últimos arneses (settings.json): cambian al abrir o guardar uno.
  const [recent, setRecent] = useState<RecentProject[]>([]);
  useEffect(() => {
    recentProjects().then(setRecent, () => setRecent([]));
  }, [filePath]);
  const otherRecent = recent.filter((r) => r.exists && r.path !== filePath);

  const treeText = useMemo(() => {
    if (!project || project.nodes.length === 0) return "";
    const rootId = project.project.main_connector_instance_id
      ? project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id)?.node_id
      : undefined;
    return buildTreeText(project.nodes, project.segments, rootId ?? project.nodes[0].id);
  }, [project]);

  // El arnés de ejemplo que trae el instalador, como proyecto sin guardar.
  async function loadDemo() {
    if (!(await confirmDiscard())) return;
    cancelProjectEdits();
    let notice: string | null;
    try {
      const sample = await invoke<{ project: ProjectData; notice: string | null }>("sample_project");
      loadProject(sample.project);
      notice = sample.notice;
    } catch (err) {
      setStatus(`Couldn't open the sample: ${err}`);
      return;
    }
    setRoute(null);
    setNet(null);
    setFilePath("");
    setStatus(notice ?? "Sample harness loaded (Save as… to keep a copy).");
  }

  async function newProject() {
    if (!(await confirmDiscard())) return;
    cancelProjectEdits();
    loadProject(await invoke<ProjectData>("new_project"));
    setFilePath("");
    setRoute(null);
    setNet(null);
    setStatus("New project: name and code in the Inspector (click the project in the tree).");
  }

  // Abrir: del explorador de archivos, o uno de los recientes.
  async function openProject(recentPath?: string) {
    if (!(await confirmDiscard())) return;
    const path = recentPath ?? (await pickFileToOpen("project"));
    if (!path) return;
    cancelProjectEdits();
    try {
      const data = await invoke<ProjectData>("open_project", { path });
      loadProject(data);
      setFilePath(path);
      setRoute(null);
      setNet(null);
      setStatus(`Opened ${fileName(path)}`);
    } catch (err) {
      setStatus(`Error opening file: ${err}`);
    }
  }

  // Guardar: al archivo abierto; si todavía no tiene (o es "Save as"), pregunta dónde.
  async function saveProject(saveAs: boolean) {
    if (!project) return;
    let path: string | null = filePath;
    if (saveAs || !isChosenPath(filePath)) {
      path = await pickFileToSave("project", `${project.project.harness_code || "project"}.harness.db`);
      if (!path) return;
    }
    try {
      // Un arnés nuevo que todavía se llama "New harness" toma el nombre del archivo.
      if (project.project.name === "New harness") {
        const stem = fileName(path).replace(/(\.harness)?\.db$/i, "");
        setProject({ ...project, project: { ...project.project, name: stem } });
      }
      await flushProjectEdits();
      await invoke("save_project", { path });
      await afterSave();
      setFilePath(path);
      setStatus(`Saved ${fileName(path)}`);
    } catch (err) {
      setStatus(`Error saving file: ${err}`);
    }
  }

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
    if (typeof result === "string") setStatus(result);
    else setProject(result);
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
    if (typeof result === "string") setStatus(result);
    else setProject(result);
  }

  async function queryWire() {
    if (!project || selectedWireId === null) return;
    await flushProjectEdits(); // la consulta se hace sobre lo que tiene el backend
    const [routeResult, netResult] = await Promise.all([
      invoke<RouteLeg[] | null>("wire_route", { wireId: selectedWireId }),
      invoke<number[]>("wire_net", { wireId: selectedWireId }),
    ]);
    setRoute(routeResult);
    setNet(netResult);
  }

  return (
    <>
      <section className="toolbar">
        <span className="file-name" title={filePath || undefined}>{filePath ? fileName(filePath) : project ? "Not saved yet" : "No file"}</span>
        <button onClick={() => void newProject()}>New</button>
        <button className="icon-button" onClick={() => void openProject()} title="Open…" aria-label="Open project file">
          <FolderIcon />
        </button>
        {otherRecent.length > 0 && (
          <select
            className="recent-select"
            value=""
            onChange={(e) => e.currentTarget.value && void openProject(e.currentTarget.value)}
            aria-label="Open a recent harness"
            title="Open a harness you used lately"
          >
            <option value="">Recent…</option>
            {otherRecent.map((r) => (
              <option key={r.path} value={r.path} title={r.path}>{fileName(r.path)}</option>
            ))}
          </select>
        )}
        <button className="icon-button" onClick={() => void saveProject(false)} disabled={!project} title="Save" aria-label="Save project file">
          <SaveIcon />
        </button>
        <button onClick={() => void saveProject(true)} disabled={!project}>Save as…</button>
        <button onClick={loadDemo}>Load sample</button>
        {status && <span className="status">{status}</span>}
      </section>

      {!project ? (
        <>
          <p>No project loaded. Open a file, start a new one or load the sample to get started. First time? The Manual tab explains it step by step.</p>
          {otherRecent.length > 0 && (
            <section className="recent-projects">
              <h3>Recent harnesses</h3>
              <ul>
                {otherRecent.map((r) => (
                  <li key={r.path}>
                    <button className="link-button" onClick={() => void openProject(r.path)}>{fileName(r.path)}</button>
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
            <h3>Nodes</h3>
            <table>
              <thead>
                <tr><th>ID</th><th>Kind</th><th>Termination</th><th title="T-mold or straight boot">Part</th><th></th></tr>
              </thead>
              <tbody>
                {project.nodes.map((node) => (
                  <tr
                    key={node.id}
                    className={`selectable-row${selection?.kind === "node" && selection.id === node.id ? " selected-row" : ""}`}
                    onClick={() => onSelect({ kind: "node", id: node.id })}
                  >
                    <td>{node.id}</td>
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
                        <select
                          value={node.termination_library_part_id ?? ""}
                          onChange={(e) => updateNode(node.id, { termination_library_part_id: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
                        >
                          <option value="">—</option>
                          {library.t_mold_defs.map((td) => (
                            <option key={td.part_id} value={td.part_id}>{partLabel(library, td.part_id)}</option>
                          ))}
                        </select>
                      )}
                      {/* El tramo sobre el que va el boot se elige en el Inspector. */}
                      {node.termination === "boot_straight" && (
                        <select
                          value={node.termination_library_part_id ?? ""}
                          onChange={(e) => updateNode(node.id, { termination_library_part_id: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
                        >
                          <option value="">—</option>
                          {library.accessory_defs.filter((a) => a.orientation === "straight").map((a) => (
                            <option key={a.part_id} value={a.part_id}>{partLabel(library, a.part_id)}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <button className="icon-button" onClick={() => removeNode(node.id)} title="Delete" aria-label="Delete node">
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="button-ghost-accent" onClick={addNode}>+ node</button>
          </section>

          <section>
            <h3>Segments</h3>
            <table>
              <thead>
                <tr><th>ID</th><th>From</th><th>To</th><th>Length (mm)</th><th>Twist pitch (mm)</th><th>Covering</th><th></th></tr>
              </thead>
              <tbody>
                {project.segments.map((segment) => (
                  <tr
                    key={segment.id}
                    className={`selectable-row${selection?.kind === "segment" && selection.id === segment.id ? " selected-row" : ""}`}
                    onClick={() => onSelect({ kind: "segment", id: segment.id })}
                  >
                    <td>{segment.id}</td>
                    <td>
                      <select value={segment.node_a_id} onChange={(e) => updateSegment(segment.id, { node_a_id: Number(e.currentTarget.value) })}>
                        {project.nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
                      </select>
                    </td>
                    <td>
                      <select value={segment.node_b_id} onChange={(e) => updateSegment(segment.id, { node_b_id: Number(e.currentTarget.value) })}>
                        {project.nodes.map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        value={segment.length_mm}
                        onChange={(e) => updateSegment(segment.id, { length_mm: Number(e.currentTarget.value) })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        value={segment.twist_pitch_mm ?? ""}
                        placeholder="(project default)"
                        onChange={(e) => updateSegment(segment.id, { twist_pitch_mm: e.currentTarget.value === "" ? null : Number(e.currentTarget.value) })}
                      />
                    </td>
                    <td>
                      <select
                        value={segment.covering_library_part_id ?? ""}
                        onChange={(e) => updateSegment(segment.id, { covering_library_part_id: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
                      >
                        <option value="">—</option>
                        {library.covering_defs.map((cd) => (
                          <option key={cd.part_id} value={cd.part_id}>{partLabel(library, cd.part_id)}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button className="icon-button" onClick={() => removeSegment(segment.id)} title="Delete" aria-label="Delete segment">
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="button-ghost-accent" onClick={addSegment} disabled={project.nodes.length === 0}>+ segment</button>
          </section>

          <section>
            <h3>Tree</h3>
            <pre className="tree">{treeText}</pre>
          </section>

          <section>
            <h3>Wire lookup (route and net)</h3>
            <div className="toolbar">
              <select value={selectedWireId ?? ""} onChange={(e) => setSelectedWireId(e.currentTarget.value ? Number(e.currentTarget.value) : null)}>
                <option value="">choose a wire…</option>
                {project.wire_instances.map((w) => (
                  <option key={w.id} value={w.id}>{w.short_id}{w.specific_name ? ` · ${w.specific_name}` : ""}</option>
                ))}
              </select>
              <button onClick={queryWire} disabled={selectedWireId === null}>Look up</button>
            </div>
            {route !== undefined && selectedWireId !== null && (
              <div className="query-result">
                <p>
                  <strong>Route:</strong>{" "}
                  {route === null
                    ? "no resolvable physical location at one of its ends"
                    : route.length === 0
                      ? "same node at both ends (zero length)"
                      : route.map((l) => `S${l.segment_id} (${(l.end_mm - l.start_mm).toFixed(0)}mm${l.straight ? ", straight" : ""})`).join(" → ")}
                </p>
                <p>
                  <strong>Net:</strong>{" "}
                  {net?.map((wireId) => project.wire_instances.find((w) => w.id === wireId)?.short_id ?? `#${wireId}`).join(", ")}
                </p>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
