import { useMemo } from "react";
import { carLayout, carPxPerMm } from "../../logic/carView";
import type { XY } from "../../logic/diagramPath";
import type { RootedTree } from "../../logic/diagramScale";
import type { CarView, Plan, PlanPoint } from "../../model/plan";
import type { ProjectData } from "../../model/project";

export interface CarPlacement {
  plan: Plan;
  pxPerMm: number;
  /** Dónde va cada nodo, en el dibujo. */
  layout: () => Map<number, { center: XY; placed: boolean }>;
  /** Lo mismo, con un nodo puesto en `desired`: lo que cuelga de él sin ubicar lo sigue. */
  drag: (id: number, desired: XY) => Map<number, { center: XY; placed: boolean }>;
  toMm: (p: XY) => XY;
  toPx: (p: PlanPoint) => XY;
}

/** El arnés abierto sobre el plano del auto (logic/carView.ts); null en las otras vistas o sin un plano elegido. */
export function useCarView({ enabled, project, tree, freeCenters }: {
  enabled: boolean;
  project: ProjectData | null;
  tree: RootedTree | null;
  freeCenters: () => Map<number, XY>;
}): CarPlacement | null {
  return useMemo(() => {
    const view = project?.project.car_view;
    if (!enabled || !tree || !view?.plan) return null;
    const pxPerMm = carPxPerMm(project!.segments.map((s) => s.length_mm));
    const toPx = ([x, y]: PlanPoint) => ({ x: x * pxPerMm, y: y * pxPerMm });
    const toMm = (p: XY) => ({ x: p.x / pxPerMm, y: p.y / pxPerMm });
    const free = freeCenters();
    const laid = (v: CarView) => new Map([...carLayout(v, tree, free)].map(([id, { at, placed }]) => [id, { center: toPx([at.x, at.y]), placed }]));
    return {
      plan: view.plan,
      pxPerMm,
      layout: () => laid(view),
      drag: (id, desired) => {
        const { x, y } = toMm(desired);
        return laid({ ...view, nodes: { ...view.nodes, [id]: [x, y] } });
      },
      toMm,
      toPx,
    };
  }, [enabled, project, tree]); // eslint-disable-line react-hooks/exhaustive-deps
}
