import { useMemo, useRef } from "react";
import { isBlock } from "../../logic/diagramLayout";
import type { Size, XY } from "../../logic/diagramPath";
import { draggedBase, scaledLayout, scaleFor, type RootedTree, type ScaledNode, type ScaleShape } from "../../logic/diagramScale";
import type { CostReport } from "../../model/calc";
import type { ProjectData } from "../../model/project";
import { PIECE_MM } from "./flowData";

export interface DiagramScale {
  /** Píxeles por mm. */
  pxPerMm: number;
  /** El arnés a escala a partir del dibujo libre (centros de los nodos). */
  layout: (base: Map<number, XY>) => Map<number, ScaledNode>;
  /** Mueve un nodo hacia `desired`; devuelve dónde queda todo. */
  drag: (id: number, desired: XY) => Map<number, ScaledNode>;
  /** El dibujo libre después de arrastrar: lo que se guarda. */
  base: () => Map<number, XY>;
}

/** El diagrama "a escala" (logic/diagramScale.ts) para el proyecto abierto; null en el dibujo libre. */
export function useDiagramScale({ enabled, project, tree, report, sizeOf, freeCenters }: {
  enabled: boolean;
  project: ProjectData | null;
  tree: RootedTree | null;
  report: CostReport | null;
  sizeOf: (id: number) => Size;
  freeCenters: () => Map<number, XY>;
}): DiagramScale | null {
  const shape = useMemo<ScaleShape | null>(() => {
    if (!enabled || !project || !tree) return null;
    const blocks = new Set(project.nodes.filter((n) => isBlock(project, n.id)).map((n) => n.id));
    const far = (segmentId: number, nodeId: number) => {
      const s = project.segments.find((x) => x.id === segmentId)!;
      return s.node_a_id === nodeId ? s.node_b_id : s.node_a_id;
    };
    const boots = new Map((report?.breakout_terminations ?? []).map((b) => [b.node_id, b.boot_tip?.segment_ids.map((id) => far(id, b.node_id)) ?? []]));
    return {
      tree,
      block: (id) => (blocks.has(id) ? sizeOf(id) : null),
      bootTargets: (id) => (blocks.has(id) ? [] : (boots.get(id) ?? [])),
      bootLength: (pxPerMm) => PIECE_MM.boot * pxPerMm,
    };
  }, [enabled, project, tree, report]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cambia con los largos o la forma del arnés, no al acomodarlo: si no, cada
  // vez que se suelta un nodo saltaría todo el dibujo.
  const lengths = project && enabled ? JSON.stringify(project.segments.map((s) => [s.id, s.node_a_id, s.node_b_id, s.length_mm])) : "";
  const pxPerMm = useMemo(() => (shape ? scaleFor(shape, freeCenters()) : 1), [lengths, shape === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const last = useRef<{ base: Map<number, XY>; scaled: Map<number, ScaledNode> }>({ base: new Map(), scaled: new Map() });
  return useMemo(() => {
    if (!shape) return null;
    const layout = (base: Map<number, XY>) => {
      last.current = { base, scaled: scaledLayout(shape, base, pxPerMm) };
      return last.current.scaled;
    };
    return {
      pxPerMm,
      layout,
      drag: (id, desired) => layout(draggedBase(shape, last.current.base, last.current.scaled, id, desired, pxPerMm)),
      base: () => last.current.base,
    };
  }, [shape, pxPerMm]);
}
