import type { Hidden } from "../model/calc";
import type { ProjectData } from "../model/project";

/** Nada oculto (mientras el núcleo no respondió, o sin proyecto). */
export const NOTHING_HIDDEN: Hidden = { connector_ids: [], wire_ids: [], splice_ids: [], ground_ids: [], segment_ids: [], node_ids: [] };

/**
 * El arnés como se arma, para dibujarlo: sin lo que el núcleo dice que está
 * oculto (`calc_results.hidden`; la regla vive allá, en model/project/built.rs).
 * Solo para mostrar: las ediciones se hacen sobre el proyecto entero, o lo
 * oculto se perdería.
 */
export function asBuilt(project: ProjectData, hidden: Hidden): ProjectData {
  if (hidden.connector_ids.length === 0 && hidden.splice_ids.length === 0) return project;
  const not = (ids: number[]) => {
    const set = new Set(ids);
    return (x: { id: number }) => !set.has(x.id);
  };
  const wires = new Set(hidden.wire_ids);
  const segments = new Set(hidden.segment_ids);
  return {
    ...project,
    connector_instances: project.connector_instances.filter(not(hidden.connector_ids)),
    wire_instances: project.wire_instances.filter(not(hidden.wire_ids)),
    splice_instances: project.splice_instances.filter(not(hidden.splice_ids)),
    ground_points: project.ground_points.filter(not(hidden.ground_ids)),
    segments: project.segments.filter(not(hidden.segment_ids)),
    nodes: project.nodes
      .filter(not(hidden.node_ids))
      .map((n) => (n.termination_segment_ids.some((s) => segments.has(s)) ? { ...n, termination_segment_ids: n.termination_segment_ids.filter((s) => !segments.has(s)) } : n)),
    twist_groups: project.twist_groups
      .map((g) => ({ ...g, wire_instance_ids: g.wire_instance_ids.filter((w) => !wires.has(w)) }))
      .filter((g) => g.wire_instance_ids.length > 0),
  };
}
