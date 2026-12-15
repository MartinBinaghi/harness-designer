import type { ConnectorInstance, Finding, Node, ProjectData, Segment, Selection } from "../../model/project";
import type { Library } from "../../model/library";
import type { CostReport } from "../../model/calc";
import { infoFor } from "../../logic/nodeLabels";
import { componentName, connectorName, spliceName } from "../../logic/names";
import { insulationColor } from "../../logic/sheets";
import { isBlock } from "../../logic/diagramLayout";
import type { RootedTree, ScaledNode } from "../../logic/diagramScale";

/** Qué muestra cada nodo y cada segmento del diagrama, armado desde el proyecto (sin React). */

export type Issue = "error" | "warning";

const TERMINATION_SHORT: Record<string, string> = {
  t_mold: "T-mold",
  adhesive_heatshrink: "Adhesive HS",
  boot_straight: "Boot",
};

/** El peor hallazgo de cada elemento del diagrama (un error gana sobre un warning). */
export function issuesByElement(project: ProjectData, findings: Finding[]) {
  const nodes = new Map<number, Issue>();
  const segments = new Map<number, Issue>();
  const mark = (map: Map<number, Issue>, id: number | null | undefined, severity: Issue) => {
    if (id == null || map.get(id) === "error") return;
    map.set(id, severity);
  };
  for (const f of findings) {
    const t = f.target;
    if (!t) continue;
    if (t.kind === "node") mark(nodes, t.id, f.severity);
    else if (t.kind === "segment") mark(segments, t.id, f.severity);
    else if (t.kind === "connector") mark(nodes, project.connector_instances.find((c) => c.id === t.id)?.node_id, f.severity);
    else if (t.kind === "ground") mark(nodes, project.ground_points.find((g) => g.id === t.id)?.node_id, f.severity);
    else if (t.kind === "splice") {
      const s = project.splice_instances.find((x) => x.id === t.id);
      if (s?.node_id != null) mark(nodes, s.node_id, f.severity);
      else mark(segments, s?.segment_id, f.severity);
    }
  }
  return { nodes, segments };
}

export type Issues = ReturnType<typeof issuesByElement>;

export function sameSelection(a: Selection, b: Selection): boolean {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}

export interface HarnessNodeData extends Record<string, unknown> {
  variant: "connector" | "ground" | "point";
  title: string;
  subtitle: string;
  /** "M"/"F" según el ConnectorDef; "?" si la biblioteca no tiene la ficha. */
  gender: string | null;
  pending: boolean;
  /** Nodo de conector/masa sin el conector o la masa asignados todavía. */
  missing: string | null;
  isMain: boolean;
  /** Terminación del breakout y splices/componentes ubicados en el nodo. */
  notes: string[];
  distanceLabel: string | null;
  selected: boolean;
  issue: Issue | null;
  /** A escala: hacia dónde sale, en cada punta, el tramo que llega a este nodo. */
  scaled: Pick<ScaledNode, "entry" | "exit"> | null;
}

/** Píxeles por milímetro de diámetro en el dibujo libre (a escala, los mismos que los largos). */
export const PX_PER_MM = 1.2;

/** Lo que lleva un tramo en una punta, de ahí para adentro. */
export type EndPiece = "boot" | "sleeve" | "mold" | null;

/** Cuánto ocupa cada pieza sobre el tramo (mm), en el dibujo. */
export const PIECE_MM: Record<Exclude<EndPiece, null>, number> = { boot: 37, sleeve: 22, mold: 20 };

/** El boot de un breakout: los tramos que salen juntos por su punta. */
export interface BootTip {
  segmentIds: number[];
  /** A qué nodo va cada uno. */
  nodeIds: number[];
  /** Diámetro del mazo que pasa por la punta (mm). */
  diameterMm: number;
  /** Cuánto ocupa el boot (mm): si alguno de sus tramos es muy corto, menos, así le queda lugar para doblar. */
  lengthMm: number;
}

/**
 * El boot del breakout `nodeId`, o null. El reporte puede ser todavía el de la
 * revisión anterior: se usan solo los tramos que siguen estando.
 */
export function bootTipAt(project: ProjectData, report: CostReport | null, nodeId: number): BootTip | null {
  const tip = report?.breakout_terminations.find((b) => b.node_id === nodeId)?.boot_tip;
  if (!tip) return null;
  const segments = project.segments.filter((s) => tip.segment_ids.includes(s.id) && (s.node_a_id === nodeId || s.node_b_id === nodeId));
  if (segments.length === 0) return null;
  const lengths = segments.map((s) => s.length_mm).filter((l) => l > 0);
  return {
    segmentIds: segments.map((s) => s.id),
    nodeIds: segments.map((s) => (s.node_a_id === nodeId ? s.node_b_id : s.node_a_id)),
    diameterMm: tip.diameter_mm,
    lengthMm: Math.min(PIECE_MM.boot, ...lengths.map((l) => l * 0.45)),
  };
}

/** Una punta del tramo en el dibujo. */
export interface SegmentEnd {
  /** Conector o masa (un bloque); si no, un breakout o punto. */
  block: boolean;
  /** En un breakout: el nodo por donde llega el tronco, y si este tramo es ese. */
  parentId: string | null;
  isTrunk: boolean;
  piece: EndPiece;
  /** Diámetro (mm) de lo más grueso que llega al nodo: la boca de su boot o molde. */
  widestMm: number;
  /** El tramo sale por la punta del boot de un breakout, junto con otros. */
  bootTip: BootTip | null;
}

/** Lo que se muestra de un segmento; las acciones las agrega la pantalla (`SegmentEdgeData`). */
export interface SegmentInfo {
  label: string;
  diameter: string | null;
  /** Diámetro final (mm); 0 si todavía no pasa ningún cable. */
  diameterMm: number;
  /** Tiene un termo asignado: se ve negro. Si no, se ven los cables. */
  covered: boolean;
  /** El color de cada cable que pasa. */
  wireColors: string[];
  ends: [SegmentEnd, SegmentEnd];
  /** Splices/componentes sobre el segmento: posición 0..1 desde el nodo A. */
  markers: { label: string; t: number }[];
  lengthMm: number;
  highlight: "none" | "net" | "wire";
  selected: boolean;
  issue: Issue | null;
}

export interface SegmentEdgeData extends SegmentInfo, Record<string, unknown> {
  /** A escala: píxeles por mm, de los largos y de los grosores; null en el dibujo libre. */
  scale: number | null;
  onSelect: () => void;
  onLengthChange: (mm: number) => void;
  onSplit: () => void;
}

/** Lo que depende de la vista y no del proyecto: selección, hallazgos, distancias. */
export interface DiagramView {
  selection: Selection;
  issues: Issues;
  distances: Record<string, number> | null;
  mainConnector: ConnectorInstance | undefined;
}

/** Datos de un nodo: bloque de conector o masa (aunque no tenga nada asignado), o punto. */
export function nodeData(project: ProjectData, library: Library, n: Node, view: DiagramView): HarnessNodeData {
  const { selection, issues, distances, mainConnector } = view;
  const genderOf = (partId: number) => {
    const def = library.connector_defs.find((cd) => cd.part_id === partId);
    return def ? (def.gender === "male" ? "M" : "F") : "?";
  };
  const connectors = project.connector_instances.filter((c) => c.node_id === n.id);
  const ground = project.ground_points.find((g) => g.node_id === n.id);
  const info = infoFor(project, n.id);
  const atNode = [
    ...project.splice_instances.filter((s) => s.node_id === n.id).map(spliceName),
    ...project.component_instances.filter((c) => c.node_id === n.id).map(componentName),
  ];
  const termination = n.termination ? TERMINATION_SHORT[n.termination] : undefined;
  const distance = distances?.[String(n.id)];
  const base = {
    notes: termination ? [termination, ...atNode] : atNode,
    selected: sameSelection(selection, info.select) || sameSelection(selection, { kind: "node", id: n.id }),
    issue: issues.nodes.get(n.id) ?? null,
    // Distancia desde el conector principal a cualquier nodo (breakout, conector, masa), salvo el propio.
    distanceLabel:
      distance !== undefined && mainConnector && n.id !== mainConnector.node_id
        ? `${Math.round(distance)} mm from ${connectorName(mainConnector)}`
        : null,
    pending: false,
    missing: null as string | null,
    isMain: false,
    gender: null as string | null,
    scaled: null,
  };
  if (connectors.length > 0) {
    return {
      ...base,
      variant: "connector",
      title: connectors.map((x) => x.short_id).join(" / "),
      subtitle: connectors.map((x) => x.name).filter(Boolean).join(" / "),
      gender: connectors.map((x) => genderOf(x.library_part_id)).join("/"),
      pending: connectors.some((x) => x.status === "pending"),
      isMain: connectors.some((x) => x.id === mainConnector?.id),
      selected: base.selected || connectors.some((x) => sameSelection(selection, { kind: "connector", id: x.id })),
    };
  }
  if (ground) return { ...base, variant: "ground", title: ground.short_id, subtitle: ground.name };
  if (n.kind === "connector_end" || n.kind === "ground_point") {
    const isGround = n.kind === "ground_point";
    return {
      ...base,
      variant: isGround ? "ground" : "connector",
      title: `Node ${n.id}`,
      subtitle: "",
      missing: isGround ? "no ground point assigned" : "no connector assigned",
    };
  }
  return { ...base, variant: "point", title: "", subtitle: "" };
}

/** Qué lleva el tramo `s` en la punta del nodo `nodeId`. */
function segmentEnd(project: ProjectData, s: Segment, nodeId: number, tree: RootedTree, report: CostReport | null, diameterOf: (segmentId: number) => number): SegmentEnd {
  const node = project.nodes.find((n) => n.id === nodeId);
  const other = s.node_a_id === nodeId ? s.node_b_id : s.node_a_id;
  const parent = tree.parent.get(nodeId)?.id;
  const block = isBlock(project, nodeId);
  const termination = (block && project.connector_instances.find((c) => c.node_id === nodeId)?.termination) || node?.termination;
  const tip = block ? null : bootTipAt(project, report, nodeId);
  const bootTip = tip?.segmentIds.includes(s.id) ? tip : null;
  const piece: EndPiece =
    termination === "adhesive_heatshrink"
      ? "sleeve"
      : termination === "t_mold"
        ? "mold"
        : // En un breakout, el boot va sobre los tramos que salen por su punta chica.
          (termination === "boot_straight" || termination === "boot_90") && (block || bootTip)
          ? "boot"
          : null;
  const atNode = project.segments.filter((x) => x.node_a_id === nodeId || x.node_b_id === nodeId);
  return { block, parentId: parent === undefined ? null : String(parent), isTrunk: parent === other, piece, widestMm: Math.max(...atNode.map((x) => diameterOf(x.id))), bootTip };
}

/** Datos de un segmento: largo, diámetro y cómo se ve, splices encima, resaltado. */
export function segmentData(
  project: ProjectData,
  s: Segment,
  report: CostReport | null,
  highlight: { wire: Set<number>; net: Set<number> },
  tree: RootedTree,
  view: Pick<DiagramView, "selection" | "issues">,
): SegmentInfo {
  const infoOf = (id: number) => report?.segment_diameters.find((x) => x.segment_id === id);
  const diameterOf = (id: number) => infoOf(id)?.final_diameter_mm ?? 0;
  const diameter = diameterOf(s.id);
  const wires = new Set(infoOf(s.id)?.wire_ids);
  const onSegment = [
    ...project.splice_instances.filter((x) => x.segment_id === s.id).map((x) => ({ ...x, label: spliceName(x) })),
    ...project.component_instances.filter((x) => x.segment_id === s.id).map((x) => ({ ...x, label: componentName(x) })),
  ];
  const markers = onSegment.map((x) => {
    const fromA = s.length_mm > 0 ? (x.offset_from_end_mm ?? 0) / s.length_mm : 0;
    const t = x.offset_from_node_id === s.node_b_id ? 1 - fromA : fromA;
    return { label: `${x.label} · ${x.offset_from_end_mm ?? 0}mm`, t: Math.min(1, Math.max(0, t)) };
  });
  return {
    label: `${s.length_mm} mm`,
    lengthMm: s.length_mm,
    diameter: diameter > 0 ? diameter.toFixed(1) : null,
    diameterMm: diameter,
    covered: s.covering_library_part_id !== null,
    wireColors: project.wire_instances.filter((w) => wires.has(w.id)).map((w) => insulationColor(w.color)),
    ends: [segmentEnd(project, s, s.node_a_id, tree, report, diameterOf), segmentEnd(project, s, s.node_b_id, tree, report, diameterOf)],
    markers,
    highlight: highlight.wire.has(s.id) ? "wire" : highlight.net.has(s.id) ? "net" : "none",
    selected: sameSelection(view.selection, { kind: "segment", id: s.id }),
    issue: view.issues.segments.get(s.id) ?? null,
  };
}
