import { blockEnd, bootEnd, bootOut, branchOut, curveLength, dot, hubEnd, minus, plus, segmentCurve, snapped, type PathEnd, type Size, type XY } from "./diagramPath.ts";

/**
 * Geometría del diagrama "a escala": la curva de cada segmento mide su largo
 * real. Del dibujo libre (posiciones guardadas o del layout automático) se
 * conserva el acomodo: cada nodo queda en su fila, a la altura que tenía
 * respecto del anterior, y avanza lo que haga falta para que la curva mida lo
 * que tiene que medir. Si el largo no alcanza para llegar a su fila, se acerca.
 *
 * Chequeo: tests/diagramScale.test.ts.
 */

interface SegmentLike {
  node_a_id: number;
  node_b_id: number;
  length_mm: number;
}

export interface RootedTree {
  /** Padre de cada nodo (salvo las raíces) y largo del segmento que los une. */
  parent: Map<number, { id: number; lengthMm: number }>;
  children: Map<number, number[]>;
  /** Orden de recorrido desde la raíz: cada nodo aparece después de su padre. */
  order: number[];
}

/** Árbol orientado desde `rootId` (y desde cada nodo suelto, para ramas desconectadas). */
export function rootedTree(segments: SegmentLike[], nodeIds: number[], rootId?: number): RootedTree {
  const neighbors = new Map<number, { id: number; lengthMm: number }[]>();
  for (const s of segments) {
    neighbors.set(s.node_a_id, [...(neighbors.get(s.node_a_id) ?? []), { id: s.node_b_id, lengthMm: s.length_mm }]);
    neighbors.set(s.node_b_id, [...(neighbors.get(s.node_b_id) ?? []), { id: s.node_a_id, lengthMm: s.length_mm }]);
  }
  const tree: RootedTree = { parent: new Map(), children: new Map(), order: [] };
  const seen = new Set<number>();
  for (const start of rootId !== undefined ? [rootId, ...nodeIds] : nodeIds) {
    if (seen.has(start)) continue;
    seen.add(start);
    const queue = [start];
    while (queue.length > 0) {
      const id = queue.shift()!;
      tree.order.push(id);
      for (const next of neighbors.get(id) ?? []) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        tree.parent.set(next.id, { id, lengthMm: next.lengthMm });
        tree.children.set(id, [...(tree.children.get(id) ?? []), next.id]);
        queue.push(next.id);
      }
    }
  }
  return tree;
}

export function descendants(tree: RootedTree, id: number): number[] {
  const out: number[] = [];
  const stack = [...(tree.children.get(id) ?? [])];
  while (stack.length > 0) {
    const next = stack.pop()!;
    out.push(next);
    stack.push(...(tree.children.get(next) ?? []));
  }
  return out;
}

/** Lo que hay que saber del arnés para ponerlo a escala. */
export interface ScaleShape {
  tree: RootedTree;
  /** Tamaño del bloque de un conector o masa; null en un breakout o punto. */
  block: (id: number) => Size | null;
  /** Los nodos a los que van los tramos que salen juntos por el boot de un breakout (vacío si no tiene). */
  bootTargets: (id: number) => number[];
  /** Largo del boot de un breakout, en el dibujo, a `pxPerMm`. */
  bootLength: (pxPerMm: number) => number;
}

/** Dónde queda un nodo a escala, y hacia dónde sale su tramo en cada punta. */
export interface ScaledNode {
  center: XY;
  /** Hacia dónde sale su tramo desde él. */
  entry: XY;
  /** Hacia dónde sale su tramo desde el nodo anterior. */
  exit: XY;
}

/** Lo menos que avanza un tramo por cada píxel que se corre de fila: más parado que esto, se acerca a la fila del anterior. */
const MIN_ADVANCE = 0.36;

/** Las puntas de un tramo a escala, con el nodo lejano en `center`. El diagrama lo dibuja con esta misma función. */
export function scaledEnds(
  from: { center: XY; block: Size | null; boot: boolean },
  to: { center: XY; block: Size | null; boot: boolean },
  { entry, exit }: Pick<ScaledNode, "entry" | "exit">,
  bootLength: number,
): [PathEnd, PathEnd] {
  const end = (node: typeof from, out: XY, trunk: boolean) =>
    node.block ? blockEnd(node.center, node.block, out) : node.boot ? bootEnd(node.center, out, bootLength) : hubEnd(node.center, out, trunk);
  return [end(from, exit, false), end(to, entry, true)];
}

/** El tramo de un nodo a su anterior en el dibujo `base`, listo para estirarlo o acortarlo. */
function strut(shape: ScaleShape, base: Map<number, XY>, id: number, parentId: number, parentAxis: XY | null, pxPerMm: number) {
  const here = base.get(id) ?? { x: 0, y: 0 };
  const there = base.get(parentId) ?? { x: 0, y: 0 };
  const axis = snapped(minus(here, there));
  const toward = (hub: number, from: XY) => shape.bootTargets(hub).map((t) => minus(base.get(t) ?? from, from));
  const bootAtParent = shape.bootTargets(parentId).includes(id);
  const bootHere = shape.bootTargets(id).includes(parentId);
  const trunk = parentAxis ?? axis;
  const exit = shape.block(parentId) ? axis : bootAtParent ? bootOut(toward(parentId, there), trunk) : branchOut(minus(here, there), trunk);
  const entry = bootHere ? bootOut(toward(id, here), axis) : { x: -axis.x, y: -axis.y };
  const from = { center: there, block: shape.block(parentId), boot: bootAtParent };
  const to = { center: here, block: shape.block(id), boot: bootHere };
  const bootLength = shape.bootLength(pxPerMm);
  const [a, b] = scaledEnds(from, to, { entry, exit }, bootLength);
  const gap = minus(b.at, a.at);
  // Cuánto se corre de fila: se conserva. Cuánto avanza: lo que pida el largo.
  const across = minus(gap, plus({ x: 0, y: 0 }, axis, dot(gap, axis)));
  const row = Math.hypot(across.x, across.y);
  const curve = (g: XY) => segmentCurve({ ...a, at: { x: 0, y: 0 } }, { ...b, at: g });
  /** La distancia entre las puntas para un "estirado" `t`: hasta 1 va en diagonal hacia su fila; de ahí en más, avanza por ella. */
  const gapAt = (t: number): XY => {
    const toRow = Math.min(t, 1);
    return plus(plus({ x: 0, y: 0 }, across, toRow), axis, row * MIN_ADVANCE * toRow + Math.max(0, t - 1));
  };
  return { axis, entry, exit, gapAt, lengthAt: (t: number) => curveLength(curve(gapAt(t))), center: (g: XY, parentCenter: XY): XY => plus(plus(parentCenter, minus(a.at, there)), plus(g, minus(here, b.at))) };
}

/** Dónde queda el nodo para que la curva de su tramo mida `length`. */
function stretched(s: ReturnType<typeof strut>, length: number, parentCenter: XY): XY {
  // Más estirado, más larga la curva: se busca por mitades. Con t = 1 + largo ya se pasa.
  let [low, high] = [0, 1 + length];
  for (let i = 0; i < 40 && high - low > 1e-3; i++) {
    const middle = (low + high) / 2;
    if (s.lengthAt(middle) < length) low = middle;
    else high = middle;
  }
  return s.center(s.gapAt((low + high) / 2), parentCenter);
}

/**
 * Píxeles por mm para que todo entre en su fila: lo que hace falta para el
 * tramo más justo, y al menos para que el más corto se vea (140 px). Con un
 * tope, para que un tramo muy corto y muy corrido no agrande todo lo demás.
 */
export function scaleFor(shape: ScaleShape, base: Map<number, XY>): number {
  const lengths = [...shape.tree.parent.values()].map((p) => p.lengthMm).filter((l) => l > 0);
  if (lengths.length === 0) return 1;
  let needed = 140 / Math.min(...lengths);
  for (const [id, { id: parentId, lengthMm }] of shape.tree.parent) {
    if (lengthMm > 0) needed = Math.max(needed, strut(shape, base, id, parentId, null, 1).lengthAt(1) / lengthMm);
  }
  return Math.min(3, Math.max(0.2, needed));
}

/** El arnés a escala, a partir del dibujo `base` (centros). Las raíces quedan donde estaban. */
export function scaledLayout(shape: ScaleShape, base: Map<number, XY>, pxPerMm: number): Map<number, ScaledNode> {
  const out = new Map<number, ScaledNode>();
  const axes = new Map<number, XY>();
  const still = { x: 1, y: 0 };
  for (const id of shape.tree.order) {
    const parent = shape.tree.parent.get(id);
    if (!parent) {
      out.set(id, { center: base.get(id) ?? { x: 0, y: 0 }, entry: still, exit: still });
      continue;
    }
    const s = strut(shape, base, id, parent.id, axes.get(parent.id) ?? null, pxPerMm);
    axes.set(id, s.axis);
    out.set(id, { center: stretched(s, parent.lengthMm * pxPerMm, out.get(parent.id)!.center), entry: s.entry, exit: s.exit });
  }
  return out;
}

/**
 * Arrastre a escala: el dibujo libre `base` con el nodo movido hacia `desired`
 * (un punto del dibujo a escala `scaled`) y lo que cuelga de él corrido igual.
 * Como un mazo agarrado de la punta, va al lugar más cercano al cursor que su
 * largo le permite. En el dibujo libre cambia solo su fila: cuánto avanza lo
 * decide el largo, y así no se estira. Una raíz se mueve libre, con todo lo suyo.
 */
export function draggedBase(shape: ScaleShape, base: Map<number, XY>, scaled: Map<number, ScaledNode>, id: number, desired: XY, pxPerMm: number): Map<number, XY> {
  const { tree } = shape;
  const here = base.get(id) ?? desired;
  const parent = tree.parent.get(id);
  let next = plus(here, minus(desired, scaled.get(id)?.center ?? desired));
  if (parent) {
    const there = base.get(parent.id) ?? here;
    const parentCenter = scaled.get(parent.id)?.center ?? there;
    const grandparent = tree.parent.get(parent.id);
    const parentAxis = grandparent ? snapped(minus(there, base.get(grandparent.id) ?? there)) : null;
    const offset = minus(desired, parentCenter);
    const axis = snapped(offset);
    const side = { x: Math.abs(axis.y), y: Math.abs(axis.x) };
    const length = parent.lengthMm * pxPerMm;
    const inRow = (row: number) =>
      // Que avance al menos lo que hace falta para que la dirección siga siendo esa.
      plus(plus(there, side, row), axis, Math.max(dot(minus(here, there), axis), Math.abs(row) / 2.9, 1));
    const reached = (row: number) => stretched(strut(shape, new Map(base).set(id, inRow(row)), id, parent.id, parentAxis, pxPerMm), length, parentCenter);
    const distance = (row: number) => {
      const to = reached(row);
      return Math.hypot(to.x - desired.x, to.y - desired.y);
    };
    // La fila más cercana al cursor: de la principal a la del cursor (o hasta donde da el largo), por tercios.
    const aimed = dot(offset, side);
    let [low, high] = [0, Math.sign(aimed) * Math.min(Math.abs(aimed), length)];
    for (let i = 0; i < 24 && Math.abs(high - low) > 0.5; i++) {
      const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
      if (distance(a) > distance(b)) low = a;
      else high = b;
    }
    // Si el largo no alcanza para esa fila, la que alcanza: si no, al volver habría que deshacer lo que no se veía.
    const [row, limit] = [(low + high) / 2, dot(minus(reached((low + high) / 2), parentCenter), side)];
    next = inRow(Math.abs(limit) < Math.abs(row) ? limit : row);
  }
  const delta = minus(next, here);
  const out = new Map(base);
  for (const moved of [id, ...descendants(tree, id)]) out.set(moved, plus(base.get(moved) ?? next, delta));
  return out;
}
