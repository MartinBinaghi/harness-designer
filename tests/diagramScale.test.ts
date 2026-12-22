// Chequeo de la geometría del diagrama a escala. Uso: pnpm test (todos) o node tests/<archivo>
import assert from "node:assert/strict";
import { curveLength, plus, sampleCurve, segmentCurve, type Size, type XY } from "../src/logic/diagramPath.ts";
import { draggedBase, lengthAsDrawn, rootedTree, scaledEnds, scaledLayout, scaleFor, type ScaledNode, type ScaleShape } from "../src/logic/diagramScale.ts";

const near = (a: number, b: number, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// 1 (principal) --1000-- 2 (breakout) --300-- 3 y 4 (conectores)
//                         \--290-- 5 (breakout) --150-- 6 (conector)
const segments = [
  { node_a_id: 1, node_b_id: 2, length_mm: 1000 },
  { node_a_id: 2, node_b_id: 3, length_mm: 300 },
  { node_a_id: 4, node_b_id: 2, length_mm: 300 },
  { node_a_id: 2, node_b_id: 5, length_mm: 290 },
  { node_a_id: 5, node_b_id: 6, length_mm: 150 },
];
const tree = rootedTree(segments, [1, 2, 3, 4, 5, 6], 1);
const size: Size = { w: 170, h: 60 };
const shape: ScaleShape = { tree, block: (id) => ([2, 5].includes(id) ? null : size), boot: (id) => (id === 2 ? { targets: [3, 4], lengthMm: 37 } : null) };
const base = new Map<number, XY>([
  [1, { x: 0, y: 0 }],
  [2, { x: 500, y: 20 }],
  [3, { x: 800, y: 100 }],
  [4, { x: 800, y: 200 }],
  [5, { x: 800, y: -300 }],
  [6, { x: 1100, y: -340 }],
]);

/** Lo que mide la curva que se dibuja para el tramo que llega a `id`. */
function drawn(layout: Map<number, ScaledNode>, id: number, k: number, of = shape) {
  const parent = of.tree.parent.get(id)!.id;
  const end = (node: number, other: number) => {
    const boot = of.boot(node);
    return { center: layout.get(node)!.center, block: of.block(node), boot: boot?.targets.includes(other) ? boot.lengthMm * k : null };
  };
  return curveLength(segmentCurve(...scaledEnds(end(parent, id), end(id, parent), layout.get(id)!)));
}

const k = scaleFor(shape, base);
const scaled = scaledLayout(shape, base, k);
// Cada curva mide su largo real, y cada nodo conserva su fila respecto del anterior.
for (const [id, { id: parent, lengthMm }] of tree.parent) {
  near(drawn(scaled, id, k), lengthMm * k);
  near(scaled.get(id)!.center.y - scaled.get(parent)!.center.y, base.get(id)!.y - base.get(parent)!.y);
}
assert.ok(scaled.get(3)!.center.x > scaled.get(2)!.center.x); // sigue para el mismo lado

// Una fila a la que el largo no llega: se acerca lo que da, y mide lo mismo.
const far = new Map(base).set(6, { x: 900, y: -2000 });
const short = scaledLayout(shape, far, k);
near(drawn(short, 6, k), 150 * k);
assert.ok(short.get(6)!.center.y < short.get(5)!.center.y);

// Arrastrar el breakout 5 a otra fila: va a la del cursor, su rama lo sigue igual y los demás no se mueven.
const before = scaled.get(5)!.center;
const moved = draggedBase(shape, base, scaled, 5, { x: before.x + 40, y: before.y + 90 }, k);
const after = scaledLayout(shape, moved, k);
near(after.get(5)!.center.y, before.y + 90);
near(drawn(after, 5, k), 290 * k);
const branch = (l: typeof scaled) => [l.get(6)!.center.x - l.get(5)!.center.x, l.get(6)!.center.y - l.get(5)!.center.y];
branch(after).forEach((v, i) => near(v, branch(scaled)[i]));
for (const still of [1, 2, 3, 4]) assert.deepEqual(after.get(still)!.center, scaled.get(still)!.center);
// El dibujo libre no se estira: solo cambia la fila.
near(moved.get(5)!.x, base.get(5)!.x, 2);

// El principal se mueve libre, con todo el arnés.
const all = scaledLayout(shape, draggedBase(shape, base, scaled, 1, { x: 40, y: -30 }, k), k);
for (const id of tree.order) {
  near(all.get(id)!.center.x - scaled.get(id)!.center.x, 40);
  near(all.get(id)!.center.y - scaled.get(id)!.center.y, -30);
}

// Un breakout (2) en el medio de 1 --1000-- 2 --largo-- 3, con el conector 3 en `at`.
function one(lengthMm: number, at: XY, boot: ReturnType<ScaleShape["boot"]> = null) {
  const tree = rootedTree([{ node_a_id: 1, node_b_id: 2, length_mm: 1000 }, { node_a_id: 2, node_b_id: 3, length_mm: lengthMm }], [1, 2, 3], 1);
  const shape: ScaleShape = { tree, block: (id) => (id === 2 ? null : size), boot: (id) => (id === 2 ? boot : null) };
  const base = new Map<number, XY>([[1, { x: -500, y: 0 }], [2, { x: 0, y: 0 }], [3, at]]);
  const k = scaleFor(shape, base);
  const scaled = scaledLayout(shape, base, k);
  return { shape, base, k, scaled, hub: scaled.get(2)!.center };
}

// Un tramo corto por un boot: no se aplasta contra el breakout, y el conector queda en su fila.
for (const lengthMm of [50, 60, 70, 80, 150]) {
  for (const y of [0, 80, -80]) {
    const t = one(lengthMm, { x: 300, y }, { targets: [3], lengthMm: Math.min(37, lengthMm * 0.45) });
    near(drawn(t.scaled, 3, t.k, t.shape), lengthMm * t.k);
    if (t.k < 3) near(t.scaled.get(3)!.center.y, y);
    if (y === 0) near(t.scaled.get(3)!.center.x - size.w / 2 - t.hub.x, lengthMm * t.k);
  }
}

// Una rama dibujada a mano: con el largo que se le pone, a la misma escala, queda donde se la soltó.
for (const at of [{ x: 420, y: 0 }, { x: 380, y: 130 }, { x: 300, y: -90 }]) {
  const d = one(300, at);
  const mm = lengthAsDrawn(d.shape, d.base, 3, 1);
  assert.equal(mm % 10, 0);
  const tree = rootedTree([{ node_a_id: 1, node_b_id: 2, length_mm: 1000 }, { node_a_id: 2, node_b_id: 3, length_mm: mm }], [1, 2, 3], 1);
  const drawnAt = scaledLayout({ ...d.shape, tree }, d.base, 1);
  near(drawnAt.get(3)!.center.x - drawnAt.get(2)!.center.x, at.x, 8);
  near(drawnAt.get(3)!.center.y - drawnAt.get(2)!.center.y, at.y, 8);
}

// Arrastrar al otro lado del breakout: en el dibujo libre queda a la misma distancia, y si vuelve, donde estaba.
const t = one(300, { x: 300, y: 0 });
const to = (x: number, y: number) => draggedBase(t.shape, t.base, t.scaled, 3, plus(t.hub, { x, y }), t.k).get(3)!;
near(to(-400, 20).x, -300);
near(to(400, 0).x, 300);
near(to(400, 0).y, 0);

// Arriba o abajo del breakout: sigue al cursor hacia los costados, sin saltar a un lado.
for (const x of [-50, -20, 0, 20, 50]) {
  const moved = draggedBase(t.shape, t.base, t.scaled, 3, plus(t.hub, { x, y: 200 }), t.k);
  const at = scaledLayout(t.shape, moved, t.k).get(3)!;
  assert.deepEqual(at.entry, { x: -0, y: -1 });
  near(at.center.x - t.hub.x, x, 1 + Math.abs(x) * 0.45); // no llega del todo: el largo da hasta ahí
  near(drawn(new Map([...t.scaled, [3, at]]), 3, t.k, t.shape), 300 * t.k);
}

// Un conector encadenado a otro, y uno del otro lado del principal: salen por atrás del conector, como
// todos sus cables, y la curva que vuelve sobre sí misma mide lo que tiene que medir, también al arrastrar.
{
  const chain = rootedTree([{ node_a_id: 1, node_b_id: 2, length_mm: 400 }, { node_a_id: 2, node_b_id: 3, length_mm: 300 }, { node_a_id: 1, node_b_id: 4, length_mm: 350 }], [1, 2, 3, 4], 1);
  const all: ScaleShape = { tree: chain, block: () => size, boot: () => null };
  const free = new Map<number, XY>([[1, { x: 0, y: 0 }], [2, { x: 500, y: 0 }], [3, { x: 900, y: 90 }], [4, { x: -400, y: 100 }]]);
  const px = scaleFor(all, free);
  const check = (layout: Map<number, ScaledNode>) => {
    for (const [id, { lengthMm }] of chain.parent) near(drawn(layout, id, px, all), lengthMm * px, 1);
    assert.equal(layout.get(1)!.entry.x, 1); // el principal mira a su primera rama
    assert.equal(layout.get(4)!.exit.x, 1);
    assert.equal(layout.get(3)!.exit.x, -1);
  };
  const layout = scaledLayout(all, free, px);
  check(layout);
  const target = plus(layout.get(3)!.center, { x: 0, y: 1 }, 60);
  check(scaledLayout(all, draggedBase(all, free, layout, 3, target, px), px));
}

// Conectores encadenados en la misma fila o en la de abajo, con un tramo corto: no quedan encimados,
// y la curva rodea al del medio en vez de pasarle por encima.
for (const row of [0, 80]) {
  const chain = rootedTree([{ node_a_id: 1, node_b_id: 2, length_mm: 400 }, { node_a_id: 2, node_b_id: 3, length_mm: 200 }], [1, 2, 3], 1);
  const all: ScaleShape = { tree: chain, block: () => size, boot: () => null };
  const free = new Map<number, XY>([[1, { x: 0, y: 0 }], [2, { x: 300, y: 0 }], [3, { x: 600, y: row }]]);
  const px = scaleFor(all, free);
  const layout = scaledLayout(all, free, px);
  near(drawn(layout, 3, px, all), 200 * px, 1);
  assert.ok(layout.get(3)!.center.x - layout.get(2)!.center.x >= size.w + 25);
  const ends = scaledEnds({ center: layout.get(2)!.center, block: size, boot: null }, { center: layout.get(3)!.center, block: size, boot: null }, layout.get(3)!);
  const beside = sampleCurve(segmentCurve(...ends)).filter((p) => p.x > 5 && p.x < 65);
  assert.ok(beside.length > 0 && beside.every((p) => Math.abs(p.y) > 25), beside.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" "));
}

console.log("diagram scale: ok");
