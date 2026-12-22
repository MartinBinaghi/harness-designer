import type { ProjectData } from "../model/project";
import { nodeChoices, segmentName } from "./nodeLabels.ts";

/**
 * Dónde está un splice, un componente o una masa: en un nodo, o sobre un tramo a
 * X mm de una de sus puntas (plan 4.2). Se elige de una sola lista con los nodos y
 * los tramos por su nombre. Chequeado en tests/placement.test.ts.
 */
export interface Place {
  node_id: number | null;
  segment_id: number | null;
  offset_from_end_mm: number | null;
  offset_from_node_id: number | null;
}

export interface PlaceOption {
  /** "node:5" o "segment:4". */
  value: string;
  label: string;
  detail?: string;
  group: string;
}

export function placeValue({ node_id, segment_id }: Pick<Place, "node_id" | "segment_id">): string | null {
  return segment_id !== null ? `segment:${segment_id}` : node_id !== null ? `node:${node_id}` : null;
}

/** Los nodos: "Motor · node 1", "Breakout 2 · node 3". */
export function nodePlaces(project: ProjectData, numbers?: Map<number, number>): PlaceOption[] {
  return nodeChoices(project, numbers).map((n) => ({ value: `node:${n.id}`, label: n.label, group: "At a connector, ground or breakout" }));
}

/** Los nodos y los tramos: "S4 · Breakout 1 – Lambda", con su largo al lado. */
export function allPlaces(project: ProjectData, numbers?: Map<number, number>): PlaceOption[] {
  return [
    ...nodePlaces(project, numbers),
    ...project.segments.map((s) => ({ value: `segment:${s.id}`, label: `S${s.id} · ${segmentName(project, s.id, numbers)}`, detail: `${s.length_mm} mm`, group: "On a segment" })),
  ];
}

/**
 * Lo mueve a otro lugar de la lista. Sobre un tramo, se mide desde la punta donde
 * estaba (al pasarlo del conector al tramo que le llega, queda a 0 mm de él, para
 * poner cuánto); si no estaba en ninguna, desde la primera.
 */
export function movedTo(project: ProjectData, before: Place, value: string): Place {
  const [kind, id] = value.split(":");
  if (kind === "node") return { node_id: Number(id), segment_id: null, offset_from_end_mm: null, offset_from_node_id: null };
  const segment = project.segments.find((s) => s.id === Number(id));
  if (!segment || segment.id === before.segment_id) return before;
  const ends = [segment.node_a_id, segment.node_b_id];
  const from = ends.find((end) => end === (before.segment_id === null ? before.node_id : before.offset_from_node_id));
  return { node_id: null, segment_id: segment.id, offset_from_end_mm: before.offset_from_end_mm ?? 0, offset_from_node_id: from ?? ends[0] };
}
