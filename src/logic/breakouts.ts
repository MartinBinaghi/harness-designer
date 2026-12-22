import type { ProjectData, Segment } from "../model/project";
import { rootedTree } from "./diagramScale.ts";

/** Un paso del recorrido del arnés: el conector principal o un breakout, y por dónde se llega. */
export interface BranchStep {
  nodeId: number;
  /** El paso del que sale; null en el principal. */
  parentNum: number | null;
  /** El tramo que llega; null en el principal. */
  segment: Segment | null;
}

/**
 * El orden en que se numeran los breakouts: el número es la posición (0 = el
 * conector principal). Desde el principal, y en cada breakout la rama más grande
 * al final: así el tronco queda 1, 2, 3… y las ramas laterales después. Es la
 * única numeración: la usan la hoja de armado, las demás hojas y la pantalla (si
 * no, el "Breakout 4" de la lista de termo era otro en el dibujo de armado).
 */
export function branchOrder(project: ProjectData): BranchStep[] {
  const main = project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id);
  const root = main?.node_id ?? project.connector_instances[0]?.node_id ?? project.nodes[0]?.id;
  if (root === undefined) return [];
  const { children, parent, order } = rootedTree(project.segments, project.nodes.map((n) => n.id), root);
  const size = new Map<number, number>();
  for (const id of [...order].reverse()) size.set(id, 1 + (children.get(id) ?? []).reduce((total, child) => total + size.get(child)!, 0));

  const steps: BranchStep[] = [];
  const visit = (nodeId: number, parentNum: number | null) => {
    const from = parent.get(nodeId)?.id;
    const num = steps.length;
    steps.push({
      nodeId,
      parentNum,
      segment: project.segments.find((s) => (s.node_a_id === nodeId && s.node_b_id === from) || (s.node_b_id === nodeId && s.node_a_id === from)) ?? null,
    });
    const further = (children.get(nodeId) ?? []).filter((id) => children.has(id));
    for (const id of further.sort((a, b) => size.get(a)! - size.get(b)!)) visit(id, num);
  };
  visit(root, null);
  return steps;
}

const numbered = new WeakMap<ProjectData, Map<number, number>>();

/** El número de cada breakout (por id de nodo), el de `branchOrder`. El conector principal no lleva. */
export function breakoutNumbers(project: ProjectData): Map<number, number> {
  let numbers = numbered.get(project);
  if (!numbers) {
    numbers = new Map(branchOrder(project).map((step, num) => [step.nodeId, num]));
    for (const [id, num] of numbers) if (num === 0) numbers.delete(id);
    numbered.set(project, numbers);
  }
  return numbers;
}
