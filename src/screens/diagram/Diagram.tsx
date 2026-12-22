import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ReactFlow, Background, BackgroundVariant, Controls, applyNodeChanges, type Node as FlowNode, type Edge, type NodeChange, type ReactFlowInstance, type FinalConnectionState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { infoFor } from "../../logic/nodeLabels";
import { connectorName } from "../../logic/names";
import { minus, plus, type XY } from "../../logic/diagramPath";
import { descendants, rootedTree } from "../../logic/diagramScale";
import { BLOCK_SIZE, POINT_SIZE, autoLayout, isBlock, rootNodeId } from "../../logic/diagramLayout";
import { addBranch, assignConnector, connectNodes, deleteNode, deleteSegment, newNode, setSegmentLength, splitSegment } from "../../logic/projectEdit";
import type { Finding, ProjectData, Selection } from "../../model/project";
import type { Library } from "../../model/library";
import type { CostReport, GaugeFacts, Hidden, PinDestinations, RouteLeg } from "../../model/calc";
import { NodeDialog } from "./NodeDialog";
import { edgeTypes, nodeTypes } from "../../components/diagram/elements";
import { FitOnOpen } from "../../components/diagram/FitOnOpen";
import { useDiagramScale } from "./useDiagramScale";
import { DIAGRAM_FIT, issuesByElement, nodeData, PASS_THROUGH, segmentData, type HarnessNodeData, type SegmentEdgeData } from "../../components/diagram/flowData";
import { asBuilt } from "../../logic/hidden";

/**
 * Diagrama de armado (plan 10.2): no escalado, con medidas. Es otra vista de
 * los mismos datos — mover un nodo guarda su posición en el proyecto (un paso
 * de undo), y la selección es la misma que usan el árbol, las tablas y el
 * inspector. También edita (plan 10.4): ramas nuevas arrastrando desde el "+"
 * de un nodo, largo con doble click en la etiqueta, breakout en un segmento,
 * Supr para borrar, doble click en un conector para asignarlo o cargar su pinout.
 */

const FIT = DIAGRAM_FIT;

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  findings: Finding[];
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Costos de la revisión actual (diámetros), o null mientras se calculan. */
  report: CostReport | null;
  /** Revisión del proyecto en el backend: las consultas de recorrido se rehacen cuando cambia. */
  projectRevision: number;
  /** "Termina en" de cada vía y calibres: para el pinout del doble clic. */
  destinations: Map<number, PinDestinations>;
  gauges: GaugeFacts | null;
  /** Ir a otra pestaña. */
  onOpen: (tab: "Library" | "Connectors") => void;
  /** Lo que no va en esta versión del arnés (calc_results). */
  hidden: Hidden;
}

export default function Diagram({ project, setProject, library, findings, selection, onSelect, report, projectRevision, destinations, gauges, onOpen, hidden }: Props) {
  // Se dibuja el arnés como se arma (sin los conectores ocultos ni lo que solo existe por ellos);
  // se edita el proyecto entero, o lo oculto se perdería.
  const shown = useMemo(() => (project ? asBuilt(project, hidden) : null), [project, hidden]);
  const [distances, setDistances] = useState<Record<string, number> | null>(null);
  const [showDistances, setShowDistances] = useState(false);
  const [highlight, setHighlight] = useState<{ wire: Set<number>; net: Set<number> }>({ wire: new Set(), net: new Set() });
  const [flowNodes, setFlowNodes] = useState<FlowNode<HarnessNodeData>[]>([]);
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode<HarnessNodeData>, Edge<SegmentEdgeData>> | null>(null);
  // A escala: la curva de cada segmento mide su largo; al arrastrar, el nodo
  // cambia de fila y avanza lo que ese largo permita (useDiagramScale).
  const [toScale, setToScale] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const flowNodesRef = useRef(flowNodes);
  flowNodesRef.current = flowNodes;
  // Mensaje corto en la barra (p. ej. por qué no se pudo borrar algo).
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);
  // Nodo abierto con doble click (asignar conector / cargar pinout).
  const [openNodeId, setOpenNodeId] = useState<number | null>(null);

  // Layout automático solo para los nodos sin posición guardada; se recalcula
  // cuando cambia la forma del árbol, no en cada edición de un campo.
  const needsLayout = !!shown && shown.nodes.some((n) => n.diagram_x == null || n.diagram_y == null);
  const shapeKey = shown
    ? JSON.stringify([rootNodeId(shown), shown.nodes.map((n) => n.id), shown.segments.map((s) => [s.node_a_id, s.node_b_id])])
    : "";
  const autoPositions = useMemo(
    () => (shown && needsLayout ? autoLayout(shown) : null),
    [shapeKey, needsLayout], // eslint-disable-line react-hooks/exhaustive-deps
  );


  const mainConnector = project?.connector_instances.find((c) => c.id === project.project.main_connector_instance_id);
  useEffect(() => {
    if (!projectRevision || !mainConnector || !showDistances) {
      setDistances(null);
      return;
    }
    let cancelled = false;
    void invoke<Record<string, number>>("node_distances", { fromNodeId: mainConnector.node_id }).then((d) => {
      if (!cancelled) setDistances(d);
    });
    return () => {
      cancelled = true;
    };
  }, [projectRevision, mainConnector?.node_id, showDistances]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cable seleccionado (desde Wires o el Inspector): se resalta su recorrido y el de toda su net.
  useEffect(() => {
    if (!projectRevision || selection?.kind !== "wire") {
      setHighlight({ wire: new Set(), net: new Set() });
      return;
    }
    const wireId = selection.id;
    let cancelled = false;
    void (async () => {
      const netIds = await invoke<number[]>("wire_net", { wireId });
      const ids = netIds.includes(wireId) ? netIds : [wireId, ...netIds];
      const routes = await Promise.all(ids.map((id) => invoke<RouteLeg[] | null>("wire_route", { wireId: id }).then((r) => r?.map((l) => l.segment_id) ?? null)));
      if (cancelled) return;
      const net = new Set(routes.flatMap((r) => r ?? []));
      const wire = new Set(routes[ids.indexOf(wireId)] ?? []);
      setHighlight({ wire, net });
    })();
    return () => {
      cancelled = true;
    };
  }, [projectRevision, selection]);

  const issues = useMemo(() => (shown ? issuesByElement(shown, findings) : null), [shown, findings]);
  const tree = useMemo(
    () => (shown ? rootedTree(shown.segments, shown.nodes.map((n) => n.id), rootNodeId(shown)) : null),
    [shown],
  );
  const sizeOf = (id: number) => {
    const size = shown && isBlock(shown, id) ? BLOCK_SIZE : POINT_SIZE;
    return { w: size.width, h: size.height };
  };
  /** Esquina (lo que guarda el proyecto y usa React Flow) de un nodo con ese centro, y al revés. */
  const cornerOf = (id: number, center: XY): XY => ({ x: center.x - sizeOf(id).w / 2, y: center.y - sizeOf(id).h / 2 });
  const centerAt = (id: number, corner: XY): XY => ({ x: corner.x + sizeOf(id).w / 2, y: corner.y + sizeOf(id).h / 2 });
  /** El dibujo libre: donde lo dejó el usuario o, si no, el layout automático. */
  const freeCenters = () =>
    new Map(
      (shown?.nodes ?? []).map((n) => {
        const corner = n.diagram_x != null && n.diagram_y != null ? { x: n.diagram_x, y: n.diagram_y } : (autoPositions?.get(n.id) ?? { x: 0, y: 0 });
        return [n.id, centerAt(n.id, corner)];
      }),
    );
  const scale = useDiagramScale({ enabled: toScale, project: shown, tree, report, freeCenters });

  /**
   * El arnés con el lugar de cada nodo ya guardado, para agregarle o sacarle algo:
   * con el layout automático, una rama nueva corría todas las demás.
   */
  function pinned(): ProjectData {
    const centers = freeCenters();
    return {
      ...project!,
      nodes: project!.nodes.map((n) => {
        const center = n.diagram_x == null || n.diagram_y == null ? centers.get(n.id) : undefined;
        if (!center) return n;
        const corner = cornerOf(n.id, center);
        return { ...n, diagram_x: Math.round(corner.x), diagram_y: Math.round(corner.y) };
      }),
    };
  }

  // Supr / Backspace borra el segmento o el nodo seleccionado (si se puede).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!project || !selection || (e.key !== "Delete" && e.key !== "Backspace")) return;
      if (rootRef.current?.closest("[hidden]")) return; // pestaña oculta (otra a la vista)
      if (document.querySelector("dialog[open]")) return; // ventana de un nodo abierta encima
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      let result: ProjectData | string | null = null;
      if (selection.kind === "segment") result = deleteSegment(pinned(), selection.id);
      else if (selection.kind === "node") result = deleteNode(pinned(), selection.id);
      else if (selection.kind === "connector" || selection.kind === "ground" || selection.kind === "splice")
        result = "Delete connectors, ground points and splices from their table (Connectors / Splices).";
      if (result === null) return;
      e.preventDefault();
      if (typeof result === "string") setNotice(result);
      else {
        setProject(result);
        onSelect(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [project, selection, setProject, onSelect]);

  // Nodos de React Flow: se reconstruyen desde el proyecto; mientras se
  // arrastra, React Flow mueve su copia local y al soltar se guarda.
  useEffect(() => {
    if (!shown || !issues || !tree) {
      setFlowNodes([]);
      return;
    }
    const free = freeCenters();
    const scaled = scale?.layout(free);
    // Se conserva el tamaño medido: sin él, React Flow vuelve a medir cada nodo y
    // mientras tanto desmonta todos los tramos (parpadeo en cada clic, y un
    // doble clic en un largo se perdía).
    const measured = new Map(flowNodesRef.current.map((n) => [n.id, n.measured]));
    setFlowNodes(
      shown.nodes.map((n) => {
        const at = scaled?.get(n.id);
        return {
          id: String(n.id),
          type: "harness",
          position: cornerOf(n.id, at?.center ?? free.get(n.id)!),
          measured: measured.get(String(n.id)),
          zIndex: 2,
          // La caja de un conector es invisible y más grande que lo que se ve: no tapa lo que pasa por ahí.
          style: isBlock(shown, n.id) ? PASS_THROUGH : undefined,
          data: { ...nodeData(shown, library, n, tree, { selection, issues, distances, mainConnector, scale: scale?.pxPerMm ?? null }), scaled: at ? { entry: at.entry, exit: at.exit } : null },
        };
      }),
    );
  }, [shown, library, autoPositions, selection, issues, distances, mainConnector, tree, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  const edges = useMemo<Edge<SegmentEdgeData>[]>(() => {
    if (!shown || !issues || !tree) return [];
    // Un tramo a un nodo que no existe no se puede dibujar (Checks lo muestra como error).
    const nodeIds = new Set(shown.nodes.map((n) => n.id));
    return shown.segments.filter((s) => nodeIds.has(s.node_a_id) && nodeIds.has(s.node_b_id)).map((s) => ({
      id: `s${s.id}`,
      source: String(s.node_a_id),
      target: String(s.node_b_id),
      sourceHandle: "c-s",
      targetHandle: "c-t",
      type: "segment",
      // El boot de un breakout, por encima de los demás tramos que salen de ahí.
      zIndex: [s.node_a_id, s.node_b_id].some((id) => shown.nodes.find((n) => n.id === id)?.termination_segment_ids.includes(s.id)) ? 1 : 0,
      data: {
        ...segmentData(shown, library, s, report, highlight, tree, { selection, issues, scale: scale?.pxPerMm ?? null }),
        onSelect: () => onSelect({ kind: "segment", id: s.id }),
        onLengthChange: (mm: number) => changeLength(s.id, mm),
        onSplit: () => split(s.id),
      },
    }));
  }, [project, shown, library, report, highlight, selection, issues, tree, scale, onSelect]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return <p>Open or load a project first (Topology tab).</p>;
  }

  /** Lo que se ve del dibujo ahora, en sus coordenadas. */
  function visibleArea() {
    const canvas = rootRef.current?.querySelector(".react-flow")?.getBoundingClientRect();
    if (!flow || !canvas) return null;
    const { x, y, zoom } = flow.getViewport();
    return { x: -x / zoom, y: -y / zoom, width: canvas.width / zoom, height: canvas.height / zoom, zoom };
  }
  const inside = (area: { x: number; y: number; width: number; height: number }, p: XY, margin = 0) =>
    p.x > area.x + margin && p.x < area.x + area.width - margin && p.y > area.y + margin && p.y < area.y + area.height - margin;

  /** Trae a la vista un lugar del dibujo, sin cambiar el zoom, si no se ve. */
  function reveal(center: XY) {
    window.setTimeout(() => {
      const area = visibleArea();
      if (area && !inside(area, center, 60 / area.zoom)) void flow!.setCenter(center.x, center.y, { zoom: area.zoom, duration: 250 });
    }, 80);
  }

  /**
   * Un largo nuevo corre todo lo que cuelga de ese tramo: si algo que se veía
   * queda afuera, la vista se aleja lo justo. Si no, no se mueve.
   */
  function changeLength(segmentId: number, mm: number) {
    const before = visibleArea();
    const centersOf = (nodes: FlowNode[]) => nodes.map((n) => ({ id: n.id, at: centerAt(Number(n.id), n.position) }));
    const seen = new Set(centersOf(flowNodesRef.current).filter((n) => before && inside(before, n.at)).map((n) => n.id));
    setProject(setSegmentLength(project!, segmentId, mm));
    if (!before) return;
    window.setTimeout(() => {
      const margin = 190; // con lugar para el nombre, que va al lado
      const at = centersOf(flowNodesRef.current).filter((n) => seen.has(n.id)).map((n) => n.at);
      if (at.every((p) => inside(before, p))) return;
      const [left, top] = [Math.min(before.x, ...at.map((p) => p.x - margin)), Math.min(before.y, ...at.map((p) => p.y - margin))];
      const [right, bottom] = [Math.max(before.x + before.width, ...at.map((p) => p.x + margin)), Math.max(before.y + before.height, ...at.map((p) => p.y + margin))];
      void flow!.fitBounds({ x: left, y: top, width: right - left, height: bottom - top }, { padding: 0, duration: 250 });
    }, 80);
  }

  function savePositions(dragged: FlowNode[]) {
    // Al primer arrastre se fijan las posiciones de todos los nodos (incluidas
    // las del layout automático), para que el dibujo quede como se ve. A
    // escala se guarda el dibujo libre con el nodo en su fila nueva: el que está
    // a la vista, estirado, sale siempre de ese.
    const byId = new Map(
      scale ? [...scale.base()].map(([id, center]) => [id, cornerOf(id, center)]) : [...flowNodesRef.current, ...dragged].map((n) => [Number(n.id), n.position]),
    );
    setProject({
      ...project!,
      nodes: project!.nodes.map((n) => {
        const p = byId.get(n.id);
        return p ? { ...n, diagram_x: Math.round(p.x), diagram_y: Math.round(p.y) } : n;
      }),
    });
  }

  function onNodesChange(changes: NodeChange<FlowNode<HarnessNodeData>>[]) {
    const dragging = scale && changes.find((c) => c.type === "position" && c.position && c.dragging);
    if (dragging && dragging.type === "position") {
      // A escala manda el largo: el nodo va a la fila del cursor, y con él lo que cuelga.
      const id = Number(dragging.id);
      const scaled = scale.drag(id, centerAt(id, dragging.position!));
      setFlowNodes((nodes) =>
        nodes.map((n) => {
          const at = scaled.get(Number(n.id));
          if (!at) return n;
          const position = cornerOf(Number(n.id), at.center);
          const before = n.data.scaled;
          const turned = !before || before.entry.x !== at.entry.x || before.entry.y !== at.entry.y || before.exit.x !== at.exit.x || before.exit.y !== at.exit.y;
          if (!turned && position.x === n.position.x && position.y === n.position.y) return n;
          return { ...n, position, data: turned ? { ...n.data, scaled: { entry: at.entry, exit: at.exit } } : n.data };
        }),
      );
      return;
    }
    setFlowNodes((ns) => applyNodeChanges(changes, ns));
  }

  // Un extremo suelto nuevo, debajo de lo que se ve (o el primero del arnés): de
  // ahí se arrastra su "+" para dibujar las ramas. El zoom queda como está.
  function addLooseNode() {
    const placed = flowNodesRef.current.map((n) => n.position);
    const first = placed.length === 0;
    const x = first ? 0 : Math.min(...placed.map((p) => p.x));
    const y = first ? 0 : Math.max(...placed.map((p) => p.y)) + 120;
    const id = project!.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
    const base = pinned();
    setProject({ ...base, nodes: [...base.nodes, newNode(id, "connector_end", Math.round(x), Math.round(y))] });
    onSelect({ kind: "node", id });
    if (!first) reveal(centerAt(id, { x, y }));
  }

  function runAutoLayout() {
    const positions = autoLayout(project!);
    scale?.adjust();
    window.setTimeout(() => void flow?.fitView({ ...FIT, duration: 200 }), 50);
    setProject({
      ...project!,
      nodes: project!.nodes.map((n) => {
        const p = positions.get(n.id);
        return p ? { ...n, diagram_x: Math.round(p.x), diagram_y: Math.round(p.y) } : n;
      }),
    });
  }

  // Lo que se crea se guarda en el dibujo libre, aunque a la vista esté a escala.
  const freeCenterOf = (id: number) => freeCenters().get(id) ?? { x: 0, y: 0 };

  function split(segmentId: number) {
    const seg = project!.segments.find((x) => x.id === segmentId);
    if (!seg) return;
    const a = freeCenterOf(seg.node_a_id);
    const b = freeCenterOf(seg.node_b_id);
    const result = splitSegment(pinned(), segmentId, { x: (a.x + b.x) / 2 - POINT_SIZE.width / 2, y: (a.y + b.y) / 2 - POINT_SIZE.height / 2 });
    if (typeof result === "string") return setNotice(result);
    setProject(result.project);
    onSelect({ kind: "node", id: result.nodeId });
  }

  /**
   * A escala, la rama suelta que se acaba de unir queda donde se la ve: el tramo
   * nuevo toma ese largo, y en el dibujo libre la rama se corre a la misma
   * distancia del nodo al que se unió.
   */
  function joinedAsDrawn(next: ProjectData, a: number, b: number): ProjectData {
    const nextTree = rootedTree(next.segments, next.nodes.map((n) => n.id), tree!.order[0]);
    const [parent, child] = nextTree.parent.get(b)?.id === a ? [a, b] : [b, a];
    const seenAt = (id: number) => {
      const node = flowNodesRef.current.find((n) => Number(n.id) === id);
      return node ? centerAt(id, node.position) : freeCenterOf(id);
    };
    const centers = freeCenters();
    const shift = minus(plus(freeCenterOf(parent), minus(seenAt(child), seenAt(parent))), freeCenterOf(child));
    const branch = new Set([child, ...descendants(nextTree, child)]);
    for (const id of branch) {
      const center = centers.get(id);
      if (center) centers.set(id, plus(center, shift));
    }
    const length = scale!.drawnLength(asBuilt(next, hidden), centers, child);
    const joined = next.segments[next.segments.length - 1].id;
    return {
      ...setSegmentLength(next, joined, length),
      nodes: next.nodes.map((n) => {
        if (!branch.has(n.id)) return n;
        const center = centers.get(n.id);
        // Lo oculto no está en el dibujo: se corre igual desde donde quedó guardado, si tiene lugar.
        const corner = center ? cornerOf(n.id, center) : n.diagram_x != null && n.diagram_y != null ? plus({ x: n.diagram_x, y: n.diagram_y }, shift) : null;
        return corner ? { ...n, diagram_x: Math.round(corner.x), diagram_y: Math.round(corner.y) } : n;
      }),
    };
  }

  // Soltar el "+" de un nodo: sobre otro nodo, los une con un segmento; en un
  // lugar vacío, crea una rama nueva (nodo de conector sin asignar) ahí.
  function onConnectEnd(event: MouseEvent | TouchEvent, state: FinalConnectionState) {
    const from = state.fromNode ? Number(state.fromNode.id) : null;
    if (from === null || !flow) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    const target = document.elementFromPoint(point.clientX, point.clientY)?.closest(".react-flow__node")?.getAttribute("data-id");
    if (target && Number(target) !== from) {
      const result = connectNodes(pinned(), from, Number(target));
      if (typeof result === "string") return setNotice(result);
      setProject(scale ? joinedAsDrawn(result, from, Number(target)) : result);
      return;
    }
    if (target) return;
    const dropped = flow.screenToFlowPosition({ x: point.clientX, y: point.clientY });
    const shownFrom = flowNodesRef.current.find((n) => Number(n.id) === from);
    const at = shownFrom ? plus(dropped, minus(freeCenterOf(from), centerAt(from, shownFrom.position))) : dropped;
    const corner = { x: at.x - BLOCK_SIZE.width / 2, y: at.y - BLOCK_SIZE.height / 2 };
    const base = pinned();
    let result = addBranch(base, from, corner);
    // A escala, el largo es el que se dibujó: la rama queda donde se la soltó.
    if (scale) {
      const centers = new Map(freeCenters()).set(result.nodeId, at);
      result = addBranch(base, from, corner, scale.drawnLength(asBuilt(result.project, hidden), centers, result.nodeId));
    }
    setProject(result.project);
    onSelect({ kind: "node", id: result.nodeId });
  }

  return (
    <div className="diagram-screen" ref={rootRef}>
      <div className="toolbar diagram-toolbar">
        <button onClick={addLooseNode} title="Add a loose connector end; then drag its '+' to draw a branch">+ Node</button>
        <button onClick={runAutoLayout} title="Rearrange the whole diagram automatically (can be undone)">
          Auto layout
        </button>
        <label title={mainConnector ? undefined : "Set a main connector for the project first"}>
          <input
            type="checkbox"
            checked={showDistances}
            disabled={!mainConnector}
            onChange={(e) => setShowDistances(e.currentTarget.checked)}
          />{" "}
          Distance from {mainConnector ? connectorName(mainConnector) : "main connector"}
        </label>
        <label title="Draw every segment with its real length. A branch you draw takes the length you gave it; dragging a node changes its row, and how far it goes is set by its length.">
          <input
            type="checkbox"
            checked={toScale}
            onChange={(e) => {
              setToScale(e.currentTarget.checked);
              window.setTimeout(() => void flow?.fitView({ ...FIT, duration: 200 }), 50);
            }}
          />{" "}
          To scale
        </label>
        {scale?.outgrown && (
          <button
            className="button-ghost-accent"
            title="Some lengths are too short or too long to be seen well at this scale. It never changes on its own while you draw"
            onClick={() => {
              scale.adjust();
              window.setTimeout(() => void flow?.fitView({ ...FIT, duration: 200 }), 50);
            }}
          >
            Adjust the scale
          </button>
        )}
        <span style={{ flex: 1 }} />
        {notice ? (
          <span className="diagram-notice" role="status">{notice}</span>
        ) : (
          <span className="hint" style={{ margin: 0 }}>{toScale ? "Segment lengths to scale" : "Not to scale · lengths in mm"}</span>
        )}
      </div>
      <div className="diagram-canvas">
        {project.nodes.length === 0 ? (
          <div className="diagram-empty">
            <p>The harness has no topology yet.</p>
            <ol className="hint">
              <li>Add the first end (usually the main connector).</li>
              <li>Hover it and drag the <strong>+</strong> that appears to draw each branch; drop on an empty spot for a new end.</li>
              <li>Double-click an end to give it a connector; double-click a length to edit it.</li>
            </ol>
            <button className="button-primary" onClick={addLooseNode}>+ Add the first node</button>
          </div>
        ) : (
          <ReactFlow
            nodes={flowNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={(_e, _node, dragged) => savePositions(dragged)}
            onNodeClick={(_e, node) => onSelect(infoFor(project, Number(node.id)).select)}
            onNodeDoubleClick={(_e, node) => setOpenNodeId(Number(node.id))}
            onConnectEnd={onConnectEnd}
            zoomOnDoubleClick={false}
            onEdgeClick={(_e, edge) => onSelect({ kind: "segment", id: Number(edge.id.slice(1)) })}
            onPaneClick={() => onSelect(null)}
            elementsSelectable={false}
            proOptions={{ hideAttribution: true }}
            onInit={setFlow}
            minZoom={0.1}
          >
            <FitOnOpen options={{ ...FIT, maxZoom: 1 }} />
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--border)" />
            <Controls showInteractive={false} fitViewOptions={FIT} />
          </ReactFlow>
        )}
        {openNodeId !== null && project.nodes.some((n) => n.id === openNodeId) && (
          <NodeDialog
            key={openNodeId}
            project={project}
            setProject={setProject}
            library={library}
            report={report}
            destinations={destinations}
            gauges={gauges}
            selection={selection}
            onSelect={onSelect}
            onOpen={onOpen}
            nodeId={openNodeId}
            onClose={() => setOpenNodeId(null)}
            onAssign={(partId, name, deviceConnectorId) => {
              const result = assignConnector(project, library, openNodeId, partId, name, deviceConnectorId);
              setProject(result.project);
              onSelect({ kind: "connector", id: result.connectorId });
            }}
          />
        )}
      </div>
    </div>
  );
}
