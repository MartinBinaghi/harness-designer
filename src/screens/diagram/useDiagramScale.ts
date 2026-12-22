import { useMemo, useRef, useState } from "react";
import { BLOCK_SIZE, isBlock } from "../../logic/diagramLayout";
import type { XY } from "../../logic/diagramPath";
import { draggedBase, lengthAsDrawn, rootedTree, scaledLayout, scaleFor, type RootedTree, type ScaledNode, type ScaleShape } from "../../logic/diagramScale";
import type { CostReport } from "../../model/calc";
import type { ProjectData } from "../../model/project";
import { bootTipAt } from "../../components/diagram/flowData";

export interface DiagramScale {
  /** Píxeles por mm. */
  pxPerMm: number;
  /**
   * Los largos de ahora piden otra escala: alguno es tan corto que no se ve bien,
   * o son todos tan largos que sobra. Se cambia con `adjust`, nunca sola.
   */
  outgrown: boolean;
  /** Elige de nuevo la escala para los largos de ahora. */
  adjust: () => void;
  /** El arnés a escala a partir del dibujo libre (centros de los nodos). */
  layout: (base: Map<number, XY>) => Map<number, ScaledNode>;
  /** Mueve un nodo hacia `desired`; devuelve dónde queda todo. */
  drag: (id: number, desired: XY) => Map<number, ScaledNode>;
  /** El dibujo libre después de arrastrar: lo que se guarda. */
  base: () => Map<number, XY>;
  /** El largo (mm) con el que el nodo `id` de `next` queda donde lo pone `base`. */
  drawnLength: (next: ProjectData, base: Map<number, XY>, id: number) => number;
}

/** Lo que hay que saber de un arnés para ponerlo a escala. */
function shapeOf(project: ProjectData, tree: RootedTree, report: CostReport | null): ScaleShape {
  const blocks = new Set(project.nodes.filter((n) => isBlock(project, n.id)).map((n) => n.id));
  const boots = new Map(
    project.nodes.flatMap(({ id }) => {
      const tip = blocks.has(id) ? null : bootTipAt(project, report, id);
      return tip ? [[id, { targets: tip.nodeIds, lengthMm: tip.lengthMm }]] : [];
    }),
  );
  return {
    tree,
    block: (id) => (blocks.has(id) ? { w: BLOCK_SIZE.width, h: BLOCK_SIZE.height } : null),
    boot: (id) => boots.get(id) ?? null,
  };
}

/** Cuánto se tiene que apartar la escala que piden los largos de la que se usa para ofrecer cambiarla. */
const [TOO_SMALL, TOO_BIG] = [1.35, 0.35];

/** El diagrama "a escala" (logic/diagramScale.ts) para el proyecto abierto; null en el dibujo libre. */
export function useDiagramScale({ enabled, project, tree, report, freeCenters }: {
  enabled: boolean;
  project: ProjectData | null;
  tree: RootedTree | null;
  report: CostReport | null;
  freeCenters: () => Map<number, XY>;
}): DiagramScale | null {
  const shape = useMemo<ScaleShape | null>(() => (enabled && project && tree ? shapeOf(project, tree, report) : null), [enabled, project, tree, report]);

  const [adjusted, setAdjusted] = useState(0);
  // La escala que piden los largos de ahora, como está acomodado.
  const lengths = project && enabled ? JSON.stringify(project.segments.map((s) => [s.id, s.node_a_id, s.node_b_id, s.length_mm])) : "";
  const wanted = useMemo(() => (shape ? scaleFor(shape, freeCenters()) : 1), [lengths, adjusted, shape === null]); // eslint-disable-line react-hooks/exhaustive-deps
  // La que se usa se elige al pasar a escala y después queda quieta (Martin,
  // 2026-12-22): recalcularla con cada rama o largo nuevo agrandaba o achicaba
  // todo lo que ya estaba dibujado, y al ir armando el arnés saltaba todo el tiempo.
  const pxPerMm = useMemo(() => wanted, [adjusted, shape === null]); // eslint-disable-line react-hooks/exhaustive-deps
  const outgrown = shape !== null && lengths !== "[]" && (wanted > pxPerMm * TOO_SMALL || wanted < pxPerMm * TOO_BIG);

  // Como estaba al acomodarlo, y el dibujo libre de ahora: cada movimiento de un
  // arrastre sale del comienzo, no del movimiento anterior.
  const start = useRef<{ base: Map<number, XY>; scaled: Map<number, ScaledNode> }>({ base: new Map(), scaled: new Map() });
  const now = useRef(start.current.base);
  return useMemo(() => {
    if (!shape) return null;
    return {
      pxPerMm,
      outgrown,
      adjust: () => setAdjusted((n) => n + 1),
      layout: (base) => {
        now.current = base;
        start.current = { base, scaled: scaledLayout(shape, base, pxPerMm) };
        return start.current.scaled;
      },
      drag: (id, desired) => {
        now.current = draggedBase(shape, start.current.base, start.current.scaled, id, desired, pxPerMm);
        return scaledLayout(shape, now.current, pxPerMm);
      },
      base: () => now.current,
      drawnLength: (next, base, id) => {
        const nextTree = rootedTree(next.segments, next.nodes.map((n) => n.id), tree?.order[0]);
        return lengthAsDrawn(shapeOf(next, nextTree, report), base, id, pxPerMm);
      },
    };
  }, [shape, pxPerMm, outgrown]); // eslint-disable-line react-hooks/exhaustive-deps
}
