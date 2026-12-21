import type { Node, ProjectData, Selection } from "../model/project";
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
export const NODE_TERMINATIONS = Object.keys(NODE_TERMINATION_LABELS) as NonNullable<Node["termination"]>[];

interface EntryInfo {
  label: string;
  select: Selection;
  dotClass: string;
}

/** Cómo se nombra un nodo en el árbol y el diagrama, y qué se selecciona al hacerle clic. */
export function infoFor(project: ProjectData, nodeId: number): EntryInfo {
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
    const label = node.termination && node.termination !== "none" ? `Breakout (${NODE_TERMINATION_LABELS[node.termination].toLowerCase()})` : "Breakout";
    return { label, select: { kind: "node", id: nodeId }, dotClass: "tree-dot-breakout" };
  }
  return { label: `Node ${nodeId}`, select: { kind: "node", id: nodeId }, dotClass: "tree-dot-node" };
}
