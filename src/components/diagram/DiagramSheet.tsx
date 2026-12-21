import { useEffect, useMemo, useRef } from "react";
import { ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow, type Edge, type Node as FlowNode } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { ProjectData } from "../../model/project";
import type { Library } from "../../model/library";
import type { CostReport } from "../../model/calc";
import { autoLayout, isBlock, rootNodeId } from "../../logic/diagramLayout";
import { rootedTree } from "../../logic/diagramScale";
import { edgeTypes, nodeTypes } from "./elements";
import { DIAGRAM_FIT, issuesByElement, nodeData, PASS_THROUGH, segmentData, type HarnessNodeData, type SegmentEdgeData } from "./flowData";

const NO_HIGHLIGHT = { wire: new Set<number>(), net: new Set<number>() };
const nothing = () => {};

/**
 * El diagrama de armado tal cual se ve en la pestaña Diagram (Martin,
 * 2026-12-21), para la hoja impresa: el mismo dibujo libre, con las mismas
 * piezas, sin botones, selección ni marcas de Checks, encuadrado en la hoja.
 * Sin los splices (Martin: no los quiere en la hoja; en la pestaña se ven).
 */
interface SheetProps {
  project: ProjectData;
  library: Library;
  report: CostReport;
  widthMm: number;
  heightMm: number;
}

export function DiagramSheet(props: SheetProps) {
  if (props.project.nodes.length === 0) return <p className="hint">The harness has no topology yet.</p>;
  return (
    <ReactFlowProvider>
      <Drawing {...props} />
    </ReactFlowProvider>
  );
}

function Drawing({ project, library, report, widthMm, heightMm }: SheetProps) {
  const box = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  // Cada cambio de datos trae nodos nuevos, que React Flow mide de nuevo: se encuadra recién con
  // todos medidos (con cajas de tamaño 0, los nombres quedaban fuera de la hoja).
  const measured = useNodesInitialized();

  const { nodes, edges } = useMemo(() => {
    const tree = rootedTree(project.segments, project.nodes.map((n) => n.id), rootNodeId(project));
    const auto = project.nodes.some((n) => n.diagram_x == null || n.diagram_y == null) ? autoLayout(project) : null;
    const mainConnector = project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id);
    const view = { selection: null, issues: issuesByElement(project, []), distances: null, mainConnector, scale: null };
    // Los splices solo se ven como rótulos (en el tramo o en el nodo): sin ellos, la hoja no los lleva.
    const drawn = { ...project, splice_instances: [] };
    const nodeIds = new Set(project.nodes.map((n) => n.id));
    return {
      nodes: project.nodes.map((n): FlowNode<HarnessNodeData> => ({
        id: String(n.id),
        type: "harness",
        position: n.diagram_x != null && n.diagram_y != null ? { x: n.diagram_x, y: n.diagram_y } : (auto?.get(n.id) ?? { x: 0, y: 0 }),
        zIndex: 2,
        style: isBlock(project, n.id) ? PASS_THROUGH : undefined,
        data: { ...nodeData(drawn, library, n, tree, view), scaled: null },
      })),
      edges: project.segments
        .filter((s) => nodeIds.has(s.node_a_id) && nodeIds.has(s.node_b_id))
        .map((s): Edge<SegmentEdgeData> => ({
          id: `s${s.id}`,
          source: String(s.node_a_id),
          target: String(s.node_b_id),
          sourceHandle: "c-s",
          targetHandle: "c-t",
          type: "segment",
          zIndex: [s.node_a_id, s.node_b_id].some((id) => project.nodes.find((n) => n.id === id)?.termination_segment_ids.includes(s.id)) ? 1 : 0,
          data: { ...segmentData(drawn, library, s, report, NO_HIGHLIGHT, tree, view), onSelect: nothing, onLengthChange: nothing, onSplit: nothing },
        })),
    };
  }, [project, library, report]);

  useEffect(() => {
    if (measured && box.current?.offsetWidth) void flow.fitView(DIAGRAM_FIT);
  }, [flow, measured, nodes, edges]);
  // Y cuando la hoja cambia de tamaño (papel, orientación) o se muestra la pestaña.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth > 0) void flow.fitView(DIAGRAM_FIT);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [flow]);

  return (
    <div ref={box} className="diagram-canvas diagram-sheet" style={{ width: `${widthMm}mm`, height: `${heightMm}mm` }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={DIAGRAM_FIT}
        minZoom={0.05}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnDrag={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        proOptions={{ hideAttribution: true }}
      />
    </div>
  );
}
