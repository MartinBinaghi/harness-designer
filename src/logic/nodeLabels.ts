import type { Node, ProjectData, Selection } from "../model/project";
import { breakoutNumbers } from "./breakouts.ts";
import { connectorName, groundName, spliceName } from "./names.ts";

/** Nombres para mostrar de los tipos de nodo y de sus terminaciones (plan 4.2, Node). */
export const NODE_KIND_LABELS: Record<Node["kind"], string> = {
  connector_end: "Connector end",
  breakout: "Breakout",
  splice_point: "Splice point",
  ground_point: "Ground point",
};
export const NODE_TERMINATION_LABELS: Record<NonNullable<Node["termination"]>, string> = {
  t_mold: "T-mold",
  adhesive_heatshrink: "Adhesive heat-shrink",
  boot_straight: "Straight boot",
  none: "None",
};
export const NODE_KINDS = Object.keys(NODE_KIND_LABELS) as Node["kind"][];

/** "node 1 · Connector end · PEDAL 2": con los conectores que tiene, por su nombre (logic/names.ts). */
export function nodeLabel(project: ProjectData, node: Node): string {
  const here = project.connector_instances.filter((c) => c.node_id === node.id).map(connectorName);
  return [`node ${node.id}`, NODE_KIND_LABELS[node.kind], ...here].join(" · ");
}
/**
 * Cómo se reconoce un nodo, en la pantalla y en las hojas: por su conector o
 * masa; un breakout, por su número (`breakoutNumbers`, el de la hoja de armado);
 * si no, por su splice o su ID. Con algo oculto, la pantalla pasa los números del
 * arnés como se arma, que son los que se imprimen.
 */
export function nodeName(project: ProjectData, nodeId: number, numbers = breakoutNumbers(project)): string {
  const connector = project.connector_instances.find((c) => c.node_id === nodeId);
  if (connector) return connectorName(connector);
  const ground = project.ground_points.find((g) => g.node_id === nodeId);
  if (ground) return groundName(ground);
  const number = numbers.get(nodeId);
  if (number !== undefined) return `Breakout ${number}`;
  const splice = project.splice_instances.find((s) => s.node_id === nodeId);
  if (splice) return spliceName(splice);
  return project.nodes.find((n) => n.id === nodeId)?.kind === "breakout" ? `Breakout (node ${nodeId})` : `Node ${nodeId}`;
}

/** Los nodos para elegir uno: qué hay ahí y su número, el de Topology y los avisos ("Motor · node 1"; sin nada, "Node 4"). */
export function nodeChoices(project: ProjectData, numbers?: Map<number, number>): { id: number; label: string }[] {
  return project.nodes.map((n) => {
    const name = nodeName(project, n.id, numbers);
    return { id: n.id, label: name === `Node ${n.id}` ? name : `${name.replace(` (node ${n.id})`, "")} · node ${n.id}` };
  });
}

/** Un tramo por sus dos puntas: "Breakout 1 – Lambda". */
export function segmentName(project: ProjectData, segmentId: number, numbers?: Map<number, number>): string {
  const seg = project.segments.find((s) => s.id === segmentId);
  return seg ? `${nodeName(project, seg.node_a_id, numbers)} – ${nodeName(project, seg.node_b_id, numbers)}` : `S${segmentId}`;
}

export const NODE_TERMINATIONS = Object.keys(NODE_TERMINATION_LABELS) as NonNullable<Node["termination"]>[];

interface EntryInfo {
  label: string;
  select: Selection;
  dotClass: string;
}

/** Cómo se nombra un nodo en el árbol y el diagrama, y qué se selecciona al hacerle clic. */
export function infoFor(project: ProjectData, nodeId: number, numbers?: Map<number, number>): EntryInfo {
  const node = project.nodes.find((n) => n.id === nodeId);
  const connector = project.connector_instances.find((c) => c.node_id === nodeId);
  if (connector) {
    return {
      // Oculto: no va en esta versión del arnés, pero sigue en el árbol para editarlo.
      label: connector.hidden ? `${connectorName(connector)} (hidden)` : connectorName(connector),
      select: { kind: "connector", id: connector.id },
      dotClass: "tree-dot-connector",
    };
  }
  const ground = project.ground_points.find((g) => g.node_id === nodeId);
  if (ground) {
    return {
      label: groundName(ground),
      select: { kind: "ground", id: ground.id },
      dotClass: "tree-dot-ground",
    };
  }
  const splice = project.splice_instances.find((s) => s.node_id === nodeId);
  if (splice) {
    return { label: splice.hidden ? `${spliceName(splice)} (hidden)` : spliceName(splice), select: { kind: "splice", id: splice.id }, dotClass: "tree-dot-splice" };
  }
  if (node?.kind === "breakout") {
    const name = nodeName(project, nodeId, numbers);
    const label = node.termination && node.termination !== "none" ? `${name} (${NODE_TERMINATION_LABELS[node.termination].toLowerCase()})` : name;
    return { label, select: { kind: "node", id: nodeId }, dotClass: "tree-dot-breakout" };
  }
  return { label: nodeName(project, nodeId, numbers), select: { kind: "node", id: nodeId }, dotClass: "tree-dot-node" };
}
