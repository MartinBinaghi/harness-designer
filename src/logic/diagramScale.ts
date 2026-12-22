import { blockEnd, bootEnd, bootOut, branchOut, curveLength, dot, hubEnd, LEAD, minus, plus, segmentCurve, snapped, type PathEnd, type Size, type XY } from "./diagramPath.ts";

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
  /** El boot de un breakout: a qué nodos van los tramos que salen juntos por él, y su largo. Null si no tiene. */
  boot: (id: number) => { targets: number[]; lengthMm: number } | null;
}

/** Dónde queda un nodo a escala, y hacia dónde sale su tramo en cada punta. */
export interface ScaledNode {
  center: XY;
  /** Hacia dónde sale su tramo desde él (en una raíz, el primero de los suyos). */
  entry: XY;
  /** Hacia dónde sale su tramo desde el nodo anterior. */
  exit: XY;
}

/** Una punta de un tramo: un bloque, el boot de un breakout (`boot`: su largo en píxeles) o un punto. */
interface ScaledEnd {
  center: XY;
  block: Size | null;
  boot: number | null;
}

/** Lo menos que avanza un tramo por cada píxel que se corre de fila: más parado que esto, se acerca a la fila del anterior. */
const MIN_ADVANCE = 0.36;

/** Las puntas de un tramo a escala, con el nodo lejano en `center`. El diagrama lo dibuja con esta misma función. */
export function scaledEnds(from: ScaledEnd, to: ScaledEnd, { entry, exit }: Pick<ScaledNode, "entry" | "exit">): [PathEnd, PathEnd] {
  const end = (node: ScaledEnd, out: XY, trunk: boolean) =>
    node.block ? blockEnd(node.center, node.block, out) : node.boot !== null ? bootEnd(node.center, out, node.boot) : hubEnd(node.center, out, trunk);
  return [end(from, exit, false), end(to, entry, true)];
}

/**
 * Hacia dónde va el tronco que llega a un nodo. En un conector del que sale el
 * arnés (la raíz), como si le llegara desde su primera rama: por ese lado, el de
 * atrás, salen todas. En un breakout sin tronco, null.
 */
function trunkAxis({ tree, block }: ScaleShape, base: Map<number, XY>, id: number): XY | null {
  const from = tree.parent.get(id)?.id ?? (block(id) ? tree.children.get(id)?.[0] : undefined);
  const [here, there] = [base.get(id), from === undefined ? undefined : base.get(from)];
  return here && there ? snapped(minus(here, there)) : null;
}

/** El tramo de un nodo a su anterior en el dibujo `base`, listo para estirarlo o acortarlo. */
function strut(shape: ScaleShape, base: Map<number, XY>, id: number, parentId: number, parentAxis: XY | null, pxPerMm: number) {
  const here = base.get(id) ?? { x: 0, y: 0 };
  const there = base.get(parentId) ?? { x: 0, y: 0 };
  const axis = snapped(minus(here, there));
  /** El boot del breakout `hub`, si el tramo a `other` sale por él. */
  const bootFor = (hub: number, other: number) => {
    const boot = shape.boot(hub);
    return boot?.targets.includes(other) ? boot : null;
  };
  const toward = (targets: number[], from: XY) => targets.map((t) => minus(base.get(t) ?? from, from));
  const bootThere = bootFor(parentId, id);
  const bootHere = bootFor(id, parentId);
  const trunk = parentAxis ?? axis;
  const exit = shape.block(parentId) ? (parentAxis ? { x: -parentAxis.x, y: -parentAxis.y } : axis) : bootThere ? bootOut(toward(bootThere.targets, there), trunk) : branchOut(minus(here, there), trunk);
  const entry = bootHere ? bootOut(toward(bootHere.targets, here), axis) : { x: -axis.x, y: -axis.y };
  const from = { center: there, block: shape.block(parentId), boot: bootThere && bootThere.lengthMm * pxPerMm };
  const to = { center: here, block: shape.block(id), boot: bootHere && bootHere.lengthMm * pxPerMm };
  const [a, b] = scaledEnds(from, to, { entry, exit });
  const gap = minus(b.at, a.at);
  // Lo más corto que puede ser: los boots, que no doblan, uno a continuación del
  // otro. De ahí en más, más estirado es siempre más largo.
  const still = { x: 0, y: 0 };
  const shortest = plus(plus(still, a.out, a.fixedLead ? a.lead : 0), b.out, b.fixedLead ? -b.lead : 0);
  // Cuánto se corre de fila: se conserva. Cuánto avanza: lo que pida el largo.
  const rest = minus(gap, shortest);
  const across = minus(rest, plus(still, axis, dot(rest, axis)));
  const row = Math.hypot(across.x, across.y);
  const curve = (g: XY) => segmentCurve({ ...a, at: still }, { ...b, at: g });
  /** La distancia entre las puntas para un "estirado" `t`: hasta 1 va en diagonal hacia su fila; de ahí en más, avanza por ella. */
  const gapAt = (t: number): XY => {
    const toRow = Math.min(t, 1);
    return plus(plus(shortest, across, toRow), axis, row * MIN_ADVANCE * toRow + Math.max(0, t - 1));
  };
  // Si sale por atrás de un conector hacia adelante, tiene que llegar más allá de él y de su nombre, con lugar para dar la vuelta: si no, quedarían encimados.
  const size = shape.block(parentId);
  const beyond = size && dot(exit, axis) < 0 ? (axis.x !== 0 ? size.w : size.h) + LEAD : 0;
  /** El "estirado" mínimo con el que llega a su fila sin pisar al anterior. */
  const clear = 1 + Math.max(0, beyond - row * MIN_ADVANCE);
  return { entry, exit, clear, gapAt, asDrawn: () => curveLength(curve(gap)), lengthAt: (t: number) => curveLength(curve(gapAt(t))), center: (g: XY, parentCenter: XY): XY => plus(plus(parentCenter, minus(a.at, there)), plus(g, minus(here, b.at))) };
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
 * El largo (mm) con el que un nodo queda donde está en `base`, a la escala
 * `pxPerMm`: el de un tramo que se dibuja a mano. Redondeado, que es a ojo.
 */
export function lengthAsDrawn(shape: ScaleShape, base: Map<number, XY>, id: number, pxPerMm: number): number {
  const parent = shape.tree.parent.get(id);
  if (!parent) return 0;
  const px = strut(shape, base, id, parent.id, trunkAxis(shape, base, parent.id), pxPerMm).asDrawn();
  return Math.max(20, Math.round(px / pxPerMm / 10) * 10);
}

const MAX_SCALE = 3;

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
    if (lengthMm === 0) continue;
    // Varias veces: los boots crecen con la escala, y comen parte de lo que se gana.
    const parentAxis = trunkAxis(shape, base, parentId);
    for (let i = 0; i < 8 && needed < MAX_SCALE; i++) {
      const s = strut(shape, base, id, parentId, parentAxis, needed);
      needed = Math.max(needed, s.lengthAt(s.clear) / lengthMm);
    }
  }
  return Math.min(MAX_SCALE, Math.max(0.2, needed));
}

/** El arnés a escala, a partir del dibujo `base` (centros). Las raíces quedan donde estaban. */
export function scaledLayout(shape: ScaleShape, base: Map<number, XY>, pxPerMm: number): Map<number, ScaledNode> {
  const out = new Map<number, ScaledNode>();
  const still = { x: 1, y: 0 };
  for (const id of shape.tree.order) {
    const parent = shape.tree.parent.get(id);
    if (!parent) {
      const center = base.get(id) ?? { x: 0, y: 0 };
      const trunk = trunkAxis(shape, base, id);
      out.set(id, { center, entry: trunk ? { x: -trunk.x, y: -trunk.y } : still, exit: still });
      continue;
    }
    const s = strut(shape, base, id, parent.id, trunkAxis(shape, base, parent.id), pxPerMm);
    out.set(id, { center: stretched(s, parent.lengthMm * pxPerMm, out.get(parent.id)!.center), entry: s.entry, exit: s.exit });
  }
  return out;
}

/**
 * Arrastre a escala: el dibujo libre `base` con el nodo movido hacia `desired`
 * (un punto del dibujo a escala `scaled`) y lo que cuelga de él corrido igual.
 * Como un mazo agarrado de la punta, va al lugar más cercano al cursor que su
 * largo le permite. En el dibujo libre cambia solo su fila o el lado para el que
 * sale: cuánto avanza lo decide el largo, y así no se estira ni se achica. Una
 * raíz se mueve libre, con todo lo suyo. Durante un arrastre, `base` y `scaled`
 * son siempre los del comienzo: así volver al lugar lo deja como estaba.
 */
export function draggedBase(shape: ScaleShape, base: Map<number, XY>, scaled: Map<number, ScaledNode>, id: number, desired: XY, pxPerMm: number): Map<number, XY> {
  const { tree } = shape;
  const here = base.get(id) ?? desired;
  const parent = tree.parent.get(id);
  let next = plus(here, minus(desired, scaled.get(id)?.center ?? desired));
  if (parent) {
    const there = base.get(parent.id) ?? here;
    const parentCenter = scaled.get(parent.id)?.center ?? there;
    const offset = minus(desired, parentCenter);
    const axis = snapped(offset);
    const side = { x: Math.abs(axis.y), y: Math.abs(axis.x) };
    const length = parent.lengthMm * pxPerMm;
    // Si cambia de lado, queda a la misma distancia del anterior que tenía.
    const was = minus(here, there);
    const advance = Math.abs(dot(snapped(was), axis)) > 0 ? Math.abs(dot(was, axis)) : Math.hypot(was.x, was.y);
    // Que avance al menos lo que hace falta para que la dirección (`snapped`) siga siendo esa.
    const steep = axis.x === 0 ? 3.1 : 1 / 2.9;
    const inRow = (row: number) => plus(plus(there, side, row), axis, Math.max(advance, Math.abs(row) * steep, 1));
    const reached = (row: number) => {
      const moved = new Map(base).set(id, inRow(row));
      return stretched(strut(shape, moved, id, parent.id, trunkAxis(shape, moved, parent.id), pxPerMm), length, parentCenter);
    };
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
