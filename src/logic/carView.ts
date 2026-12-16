import type { CarView, Plan, PlanPoint } from "../model/plan";
import type { ProjectData, Segment } from "../model/project";
import { minus, type XY } from "./diagramPath.ts";
import type { RootedTree } from "./diagramScale.ts";

/**
 * El arnés sobre el plano del auto (Martin, 2026-12-15): cada nodo va en su
 * lugar real y cada tramo, por donde pasa; con eso se ve si su largo llega y
 * cuánto sobra. Todo en mm del plano. Es una medida aproximada: el plano no ve
 * las subidas ni las vueltas, así que el largo cargado nunca cambia solo.
 *
 * Funciones puras, sin React; chequeo en tests/carView.test.ts.
 */

export const toPoint = ([x, y]: PlanPoint): XY => ({ x, y });
const fromPoint = ({ x, y }: XY): PlanPoint => [Math.round(x), Math.round(y)];

export interface CarNode {
  at: XY;
  /** Lo ubicó el usuario; si no, sigue al anterior, en la dirección que tiene en el dibujo libre y a la distancia de su largo. */
  placed: boolean;
}

/** Dónde va cada nodo. `free`: sus centros en el dibujo libre. */
export function carLayout(view: CarView, tree: RootedTree, free: Map<number, XY>): Map<number, CarNode> {
  const out = new Map<number, CarNode>();
  const roots: number[] = [];
  for (const id of tree.order) {
    const own = view.nodes[id];
    const parent = tree.parent.get(id);
    if (!parent) roots.push(id);
    if (own) out.set(id, { at: toPoint(own), placed: true });
    else if (!parent) out.set(id, { at: { x: 0, y: 0 }, placed: false });
    else {
      const offset = minus(free.get(id) ?? { x: 1, y: 0 }, free.get(parent.id) ?? { x: 0, y: 0 });
      const distance = Math.hypot(offset.x, offset.y) || 1;
      const from = out.get(parent.id)!.at;
      out.set(id, { at: { x: from.x + (offset.x / distance) * parent.lengthMm, y: from.y + (offset.y / distance) * parent.lengthMm }, placed: false });
    }
  }
  // Las ramas sin ningún nodo ubicado se presentan en el medio del auto; con alguno, lo que cuelga de él ya está en su lugar.
  for (const root of roots.filter((id) => !out.get(id)!.placed)) {
    const branch = [root, ...followers(view, tree, root)];
    const xs = branch.map((id) => out.get(id)!.at.x);
    const ys = branch.map((id) => out.get(id)!.at.y);
    const middle = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const target = { x: (view.plan?.width_mm ?? 0) / 2, y: (view.plan?.height_mm ?? 0) / 2 };
    for (const id of branch) {
      const { at } = out.get(id)!;
      out.set(id, { at: { x: at.x - middle.x + target.x, y: at.y - middle.y + target.y }, placed: false });
    }
  }
  return out;
}

/** Los nodos sin ubicar que cuelgan de `id` sin ninguno ubicado en el medio: van a donde vaya él. */
function followers(view: CarView, tree: RootedTree, id: number): number[] {
  return (tree.children.get(id) ?? []).filter((child) => !view.nodes[child]).flatMap((child) => [child, ...followers(view, tree, child)]);
}

/**
 * Píxeles del dibujo por mm del auto: los conectores y los textos tienen un
 * tamaño fijo, así que un arnés de tramos cortos (motor) necesita el plano más
 * grande para que se lean. De a saltos: cambiar un largo no mueve el dibujo.
 */
export function carPxPerMm(lengths: number[]): number {
  const sorted = lengths.filter((l) => l > 0).sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)] ?? 1000;
  return middle >= 600 ? 0.4 : middle >= 350 ? 0.8 : 1.5;
}

/** Lo que mide el recorrido de un tramo en el plano (mm), yendo derecho de un punto al otro. */
export const routeLength = (points: XY[]) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);

/** Diferencia que no vale la pena marcar: lo que se puede errar al ubicar algo con el mouse (mm). */
const TOLERANCE_MM = 10;

/** Cuánto le sobra (o, negativo, le falta) al largo cargado para llegar por ese recorrido (mm); 0 si da justo. */
export const spareLength = (lengthMm: number, planMm: number) => (Math.abs(lengthMm - planMm) > TOLERANCE_MM ? Math.round(lengthMm - planMm) : 0);

/** La medida del plano como largo: para arriba, de a 10 mm. */
export const suggestedLength = (planMm: number) => Math.max(10, Math.ceil(planMm / 10 - 0.05) * 10);

const edit = (project: ProjectData, patch: Partial<CarView>): ProjectData => ({ ...project, project: { ...project.project, car_view: { ...project.project.car_view, ...patch } } });

export const setPlan = (project: ProjectData, plan: Plan | null) => edit(project, { plan });

export const placeNode = (project: ProjectData, id: number, at: XY) => edit(project, { nodes: { ...project.project.car_view.nodes, [id]: fromPoint(at) } });

export function setRoute(project: ProjectData, segmentId: number, route: XY[]): ProjectData {
  const { [segmentId]: _, ...others } = project.project.car_view.routes;
  return edit(project, { routes: route.length > 0 ? { ...others, [segmentId]: route.map(fromPoint) } : others });
}

export const clearPlacement = (project: ProjectData) => edit(project, { nodes: {}, routes: {} });

/** Sin lo de los nodos y tramos que ya no están: sus números se pueden volver a usar. */
export function pruneCarView(project: ProjectData): ProjectData {
  const { nodes, routes } = project.project.car_view;
  const keep = <T>(all: Record<string, T>, ids: Set<string>) => Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id)));
  return edit(project, {
    nodes: keep(nodes, new Set(project.nodes.map((n) => String(n.id)))),
    routes: keep(routes, new Set(project.segments.map((s) => String(s.id)))),
  });
}

/** Parte un recorrido por la mitad de lo que mide: el punto, y por dónde dobla cada parte. */
export function splitRoute(points: XY[]): { at: XY; before: XY[]; after: XY[] } {
  let left = routeLength(points) / 2;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const leg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= leg) {
      const t = leg > 0 ? left / leg : 0;
      return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, before: points.slice(1, i), after: points.slice(i, -1) };
    }
    left -= leg;
  }
  return { at: points[points.length - 1], before: points.slice(1, -1), after: [] };
}

/** Después de partir `seg` en el nodo `mid`: si estaba en su lugar, el breakout va en la mitad de su recorrido y cada parte dobla por donde doblaba. */
export function splitOnCar(project: ProjectData, seg: Segment, route: PlanPoint[], mid: number): ProjectData {
  const { nodes } = project.project.car_view;
  const [a, b] = [nodes[seg.node_a_id], nodes[seg.node_b_id]];
  const second = project.segments.find((s) => s.node_a_id === mid && s.node_b_id === seg.node_b_id);
  if (!a || !b || !second) return project;
  const { at, before, after } = splitRoute([a, ...route, b].map(toPoint));
  return setRoute(setRoute(placeNode(project, mid, at), seg.id, before), second.id, after);
}

/** La escala escrita en el plano: la de "escala 1:11" o, si no, el primer 1:N razonable. */
export function writtenScale(text: string): number | null {
  const found = /(?:escala|scale|esc\.?)\s*:?\s*1\s*[:/]\s*(\d+(?:[.,]\d+)?)/i.exec(text) ?? /(?:^|[^\d:/.,])1\s*:\s*(\d+(?:[.,]\d+)?)(?![\d:])/.exec(text);
  const scale = found ? Number(found[1].replace(",", ".")) : 0;
  return scale > 1 && scale <= 200 ? scale : null;
}
