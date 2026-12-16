import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ReactFlow, Background, BackgroundVariant, Controls, ViewportPortal, applyNodeChanges, type Node as FlowNode, type Edge, type NodeChange, type ReactFlowInstance, type FinalConnectionState } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { infoFor } from "../../logic/nodeLabels";
import { connectorName } from "../../logic/names";
import { minus, plus, type XY } from "../../logic/diagramPath";
import { clearPlacement, placeNode, setRoute, splitOnCar } from "../../logic/carView";
import { rootedTree } from "../../logic/diagramScale";
import { BLOCK_SIZE, POINT_SIZE, autoLayout, isBlock, rootNodeId } from "../../logic/diagramLayout";
import { addBranch, assignConnector, connectNodes, deleteNode, deleteSegment, newNode, setSegmentLength, splitSegment } from "../../logic/projectEdit";
import type { Finding, ProjectData, Selection } from "../../model/project";
import type { Library } from "../../model/library";
import type { CostReport, GaugeFacts, PinDestinations, RouteLeg } from "../../model/calc";
import { NodeDialog } from "./NodeDialog";
import { edgeTypes, nodeTypes } from "./elements";
import { CarPlanChooser, CarPlanLayer, CarPlanSelect } from "./CarPlanPicker";
import { useCarView } from "./useCarView";
import { useDiagramScale } from "./useDiagramScale";
import { issuesByElement, nearestBend, nodeData, segmentData, type HarnessNodeData, type SegmentEdgeData } from "./flowData";

/**
 * Diagrama de armado (plan 10.2): no escalado, con medidas. Es otra vista de
 * los mismos datos — mover un nodo guarda su posición en el proyecto (un paso
 * de undo), y la selección es la misma que usan el árbol, las tablas y el
 * inspector. También edita (plan 10.4): ramas nuevas arrastrando desde el "+"
 * de un nodo, largo con doble click en la etiqueta, breakout en un segmento,
 * Supr para borrar, doble click en un conector para asignarlo o cargar su pinout.
 */

/** Al encuadrar, lugar a los costados para los nombres: van al lado del conector, fuera de la caja que mide React Flow. */
const FIT = { padding: { x: "90px", y: "40px" } } as const;
const HINT: Record<View, string> = {
  free: "Not to scale · lengths in mm",
  scale: "Segment lengths to scale",
  car: "Approximate: drag each end to where it goes",
};
const PASS_THROUGH = { pointerEvents: "none" } as const;

/** Cómo se ve: acomodado a gusto, con los largos a escala, o sobre el plano del auto. */
type View = "free" | "scale" | "car";

interface Props {
  project: ProjectData | null;
  setProject: (p: ProjectData) => void;
  library: Library;
  setLibrary: (l: Library) => void;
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
}

export default function Diagram({ project, setProject, library, setLibrary, findings, selection, onSelect, report, projectRevision, destinations, gauges, onOpen }: Props) {
  const [distances, setDistances] = useState<Record<string, number> | null>(null);
  const [showDistances, setShowDistances] = useState(false);
  const [highlight, setHighlight] = useState<{ wire: Set<number>; net: Set<number> }>({ wire: new Set(), net: new Set() });
  const [flowNodes, setFlowNodes] = useState<FlowNode<HarnessNodeData>[]>([]);
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode<HarnessNodeData>, Edge<SegmentEdgeData>> | null>(null);
  // A escala, la curva de cada segmento mide su largo: al arrastrar, el nodo
  // cambia de fila y avanza lo que ese largo permita (useDiagramScale). En el
  // auto, cada nodo va en su lugar del plano y se ve si el largo llega (useCarView).
  const [view, setView] = useState<View>("free");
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
  const needsLayout = !!project && project.nodes.some((n) => n.diagram_x == null || n.diagram_y == null);
  const shapeKey = project
    ? JSON.stringify([rootNodeId(project), project.nodes.map((n) => n.id), project.segments.map((s) => [s.node_a_id, s.node_b_id])])
    : "";
  const autoPositions = useMemo(
    () => (project && needsLayout ? autoLayout(project) : null),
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

  const issues = useMemo(() => (project ? issuesByElement(project, findings) : null), [project, findings]);
  const tree = useMemo(
    () => (project ? rootedTree(project.segments, project.nodes.map((n) => n.id), rootNodeId(project)) : null),
    [project],
  );
  const sizeOf = (id: number) => {
    const size = project && isBlock(project, id) ? BLOCK_SIZE : POINT_SIZE;
    return { w: size.width, h: size.height };
  };
  /** Esquina (lo que guarda el proyecto y usa React Flow) de un nodo con ese centro, y al revés. */
  const cornerOf = (id: number, center: XY): XY => ({ x: center.x - sizeOf(id).w / 2, y: center.y - sizeOf(id).h / 2 });
  const centerAt = (id: number, corner: XY): XY => ({ x: corner.x + sizeOf(id).w / 2, y: corner.y + sizeOf(id).h / 2 });
  /** El dibujo libre: donde lo dejó el usuario o, si no, el layout automático. */
  const freeCenters = () =>
    new Map(
      (project?.nodes ?? []).map((n) => {
        const corner = n.diagram_x != null && n.diagram_y != null ? { x: n.diagram_x, y: n.diagram_y } : (autoPositions?.get(n.id) ?? { x: 0, y: 0 });
        return [n.id, centerAt(n.id, corner)];
      }),
    );
  const car = useCarView({ enabled: view === "car", project, tree, freeCenters });
  const scale = useDiagramScale({ enabled: view === "scale", project, tree, report, sizeOf, freeCenters });

  // Al pasar al auto o cambiar de plano, se ve el auto entero.
  const carSize = car && `${car.plan.image} ${car.plan.width_mm} ${car.plan.height_mm} ${car.pxPerMm}`;
  useEffect(() => {
    if (!car || !flow) return;
    const bounds = { x: 0, y: 0, width: car.plan.width_mm * car.pxPerMm, height: car.plan.height_mm * car.pxPerMm };
    const t = window.setTimeout(() => void flow.fitBounds(bounds, { padding: 0.02, duration: 200 }), 50);
    return () => window.clearTimeout(t);
  }, [carSize, flow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Supr / Backspace borra el segmento o el nodo seleccionado (si se puede).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!project || !selection || (e.key !== "Delete" && e.key !== "Backspace")) return;
      if (rootRef.current?.closest("[hidden]")) return; // pestaña oculta (otra a la vista)
      if (document.querySelector("dialog[open]")) return; // ventana de un nodo abierta encima
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      let result: ProjectData | string | null = null;
      if (selection.kind === "segment") result = deleteSegment(project, selection.id);
      else if (selection.kind === "node") result = deleteNode(project, selection.id);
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
    if (!project || !issues || !tree) {
      setFlowNodes([]);
      return;
    }
    const free = freeCenters();
    const scaled = scale?.layout(free);
    const onCar = car?.layout();
    // Se conserva el tamaño medido: sin él, React Flow vuelve a medir cada nodo y
    // mientras tanto desmonta todos los tramos (parpadeo en cada clic, y un
    // doble clic en un largo se perdía).
    const measured = new Map(flowNodesRef.current.map((n) => [n.id, n.measured]));
    setFlowNodes(
      project.nodes.map((n) => {
        const at = scaled?.get(n.id);
        const there = onCar?.get(n.id);
        const bend = there ? nearestBend(project, tree, n.id) : null;
        return {
          id: String(n.id),
          type: "harness",
          position: cornerOf(n.id, there?.center ?? at?.center ?? free.get(n.id)!),
          measured: measured.get(String(n.id)),
          zIndex: 2,
          // La caja de un conector es invisible y más grande que lo que se ve: no tapa lo que pasa por ahí.
          style: isBlock(project, n.id) ? PASS_THROUGH : undefined,
          data: {
            ...nodeData(project, library, n, tree, { selection, issues, distances, mainConnector, scale: scale?.pxPerMm ?? null, onCar: !!car }),
            scaled: at ? { entry: at.entry, exit: at.exit } : null,
            car: there && car ? { placed: there.placed, toward: bend && car.toPx(bend) } : null,
          },
        };
      }),
    );
  }, [project, library, autoPositions, selection, issues, distances, mainConnector, tree, scale, car]); // eslint-disable-line react-hooks/exhaustive-deps

  const edges = useMemo<Edge<SegmentEdgeData>[]>(() => {
    if (!project || !issues || !tree) return [];
    // Un tramo a un nodo que no existe no se puede dibujar (Checks lo muestra como error).
    const nodeIds = new Set(project.nodes.map((n) => n.id));
    return project.segments.filter((s) => nodeIds.has(s.node_a_id) && nodeIds.has(s.node_b_id)).map((s) => ({
      id: `s${s.id}`,
      source: String(s.node_a_id),
      target: String(s.node_b_id),
      sourceHandle: "c-s",
      targetHandle: "c-t",
      type: "segment",
      // El boot de un breakout, por encima de los demás tramos que salen de ahí.
      zIndex: [s.node_a_id, s.node_b_id].some((id) => project.nodes.find((n) => n.id === id)?.termination_segment_ids.includes(s.id)) ? 1 : 0,
      data: {
        ...segmentData(project, library, s, report, highlight, tree, { selection, issues, scale: scale?.pxPerMm ?? null, onCar: !!car }),
        car: car && {
          pxPerMm: car.pxPerMm,
          route: (project.project.car_view.routes[s.id] ?? []).map(car.toPx),
          placed: [s.node_a_id, s.node_b_id].every((id) => project.project.car_view.nodes[id]),
          onRoute: (route: XY[]) => setProject(setRoute(project, s.id, route.map(car.toMm))),
        },
        onSelect: () => onSelect({ kind: "segment", id: s.id }),
        onLengthChange: (mm: number) => setProject(setSegmentLength(project, s.id, mm)),
        onSplit: () => split(s.id),
      },
    }));
  }, [project, library, report, highlight, selection, issues, tree, scale, car, onSelect]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return <p>Open or load a project first (Topology tab).</p>;
  }

  const placedCount = project.nodes.filter((n) => project.project.car_view.nodes[n.id]).length;

  function showView(next: View) {
    setView(next);
    if (next !== "car") window.setTimeout(() => void flow?.fitView({ ...FIT, duration: 200 }), 50);
  }

  function savePositions(dragged: FlowNode[]) {
    if (car) return dragged[0] && setProject(dragged.reduce((p, n) => placeNode(p, Number(n.id), car.toMm(centerAt(Number(n.id), n.position))), project!));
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
    const moving = scale ?? car;
    const dragging = moving && changes.find((c) => c.type === "position" && c.position && c.dragging);
    if (dragging && dragging.type === "position") {
      // A escala manda el largo: el nodo va a la fila del cursor, y con él lo que
      // cuelga. En el auto va a donde se lo lleve, y lo sigue lo que no está ubicado.
      const id = Number(dragging.id);
      const moved: Map<number, { center: XY; entry?: XY; exit?: XY }> = moving.drag(id, centerAt(id, dragging.position!));
      setFlowNodes((nodes) =>
        nodes.map((n) => {
          const at = moved.get(Number(n.id));
          if (!at) return n;
          const position = cornerOf(Number(n.id), at.center);
          const before = n.data.scaled;
          const { entry, exit } = at;
          const turned = entry && exit && (!before || before.entry.x !== entry.x || before.entry.y !== entry.y || before.exit.x !== exit.x || before.exit.y !== exit.y);
          if (!turned && position.x === n.position.x && position.y === n.position.y) return n;
          return { ...n, position, data: turned ? { ...n.data, scaled: { entry, exit } } : n.data };
        }),
      );
      return;
    }
    setFlowNodes((ns) => applyNodeChanges(changes, ns));
  }

  // Un extremo suelto nuevo, debajo de lo que ya hay (o el primero del arnés):
  // de ahí se arrastra su "+" para dibujar las ramas.
  function addLooseNode() {
    const placed = [...freeCenters()].map(([id, center]) => cornerOf(id, center));
    const x = placed.length > 0 ? Math.min(...placed.map((p) => p.x)) : 0;
    const y = placed.length > 0 ? Math.max(...placed.map((p) => p.y)) + 120 : 0;
    const id = project!.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
    setProject({
      ...project!,
      nodes: [...project!.nodes, newNode(id, "connector_end", x, y)],
    });
    onSelect({ kind: "node", id });
    window.setTimeout(() => void flow?.fitView({ ...FIT, duration: 200, maxZoom: 1 }), 80);
  }

  function runAutoLayout() {
    const positions = autoLayout(project!);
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
    const result = splitSegment(project!, segmentId, { x: (a.x + b.x) / 2 - POINT_SIZE.width / 2, y: (a.y + b.y) / 2 - POINT_SIZE.height / 2 });
    if (typeof result === "string") return setNotice(result);
    setProject(car ? splitOnCar(result.project, seg, project!.project.car_view.routes[segmentId] ?? [], result.nodeId) : result.project);
    onSelect({ kind: "node", id: result.nodeId });
  }

  // Soltar el "+" de un nodo: sobre otro nodo, los une con un segmento; en un
  // lugar vacío, crea una rama nueva (nodo de conector sin asignar) ahí.
  function onConnectEnd(event: MouseEvent | TouchEvent, state: FinalConnectionState) {
    const from = state.fromNode ? Number(state.fromNode.id) : null;
    if (from === null || !flow) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    const target = document.elementFromPoint(point.clientX, point.clientY)?.closest(".react-flow__node")?.getAttribute("data-id");
    if (target && Number(target) !== from) {
      const result = connectNodes(project!, from, Number(target));
      if (typeof result === "string") return setNotice(result);
      setProject(result);
      return;
    }
    if (target) return;
    const dropped = flow.screenToFlowPosition({ x: point.clientX, y: point.clientY });
    const shown = flowNodesRef.current.find((n) => Number(n.id) === from);
    const at = shown ? plus(dropped, minus(freeCenterOf(from), centerAt(from, shown.position))) : dropped;
    const result = addBranch(project!, from, { x: at.x - BLOCK_SIZE.width / 2, y: at.y - BLOCK_SIZE.height / 2 });
    setProject(car ? placeNode(result.project, result.nodeId, car.toMm(dropped)) : result.project);
    onSelect({ kind: "node", id: result.nodeId });
  }

  return (
    <div className="diagram-screen" ref={rootRef}>
      <div className="toolbar diagram-toolbar">
        <button onClick={addLooseNode} title="Add a loose connector end; then drag its '+' to draw a branch">+ Node</button>
        {view !== "car" && (
          <button onClick={runAutoLayout} title="Rearrange the whole diagram automatically (can be undone)">Auto layout</button>
        )}
        <label title={mainConnector ? undefined : "Set a main connector for the project first"}>
          <input
            type="checkbox"
            checked={showDistances}
            disabled={!mainConnector}
            onChange={(e) => setShowDistances(e.currentTarget.checked)}
          />{" "}
          Distance from {mainConnector ? connectorName(mainConnector) : "main connector"}
        </label>
        <label>
          View
          <select value={view} onChange={(e) => showView(e.currentTarget.value as View)}>
            <option value="free">Free</option>
            <option value="scale">To scale</option>
            <option value="car">On the car</option>
          </select>
        </label>
        {car && (
          <>
            <CarPlanSelect project={project} setProject={setProject} library={library} setLibrary={setLibrary} />
            {(placedCount > 0 || Object.keys(project.project.car_view.routes).length > 0) && (
              <button onClick={() => setProject(clearPlacement(project))} title="Forget where every node goes on the car and how its segments bend (can be undone)">Clear placement</button>
            )}
          </>
        )}
        <span style={{ flex: 1 }} />
        {notice ? (
          <span className="diagram-notice" role="status">{notice}</span>
        ) : (
          <span className="hint" style={{ margin: 0 }}>{HINT[view]}{car && placedCount < project.nodes.length && ` · ${placedCount} of ${project.nodes.length} in place`}</span>
        )}
      </div>
      <div className={`diagram-canvas${car ? " dg-on-car" : ""}`}>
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
        ) : view === "car" && !car ? (
          <CarPlanChooser project={project} setProject={setProject} library={library} setLibrary={setLibrary} />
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
            fitView={!car}
            fitViewOptions={FIT}
            proOptions={{ hideAttribution: true }}
            onInit={setFlow}
            minZoom={car ? 0.03 : 0.1}
          >
            {car && <ViewportPortal><CarPlanLayer plan={car.plan} pxPerMm={car.pxPerMm} /></ViewportPortal>}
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
