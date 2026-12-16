// Chequeo del arnés sobre el plano del auto. Uso: pnpm test (todos) o node tests/<archivo>
import assert from "node:assert/strict";
import { carLayout, carPxPerMm, clearPlacement, placeNode, pruneCarView, routeLength, setRoute, spareLength, splitOnCar, splitRoute, suggestedLength, writtenScale } from "../src/logic/carView.ts";
import { pathLength, roundedPath } from "../src/logic/diagramPath.ts";
import { rootedTree } from "../src/logic/diagramScale.ts";
import type { CarView } from "../src/model/plan.ts";
import type { ProjectData } from "../src/model/project.ts";

const near = (a: number, b: number, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// 1 (principal) --1000-- 2 (breakout) --300-- 3 y --400-- 4
const segments = [
  { id: 1, node_a_id: 1, node_b_id: 2, length_mm: 1000 },
  { id: 2, node_a_id: 2, node_b_id: 3, length_mm: 300 },
  { id: 3, node_a_id: 4, node_b_id: 2, length_mm: 400 },
];
const tree = rootedTree(segments, [1, 2, 3, 4], 1);
const free = new Map([[1, { x: 0, y: 0 }], [2, { x: 300, y: 0 }], [3, { x: 600, y: 0 }], [4, { x: 300, y: 80 }]]);
const view: CarView = { plan: { name: "Corolla", image: "x", width_mm: 4000, height_mm: 2000 }, nodes: {}, routes: {} };
const distance = (l: ReturnType<typeof carLayout>, a: number, b: number) => Math.hypot(l.get(a)!.at.x - l.get(b)!.at.x, l.get(a)!.at.y - l.get(b)!.at.y);

// Sin ubicar nada: el arnés entero en el medio del auto, con sus largos, en la dirección del dibujo libre.
const start = carLayout(view, tree, free);
for (const s of segments) near(distance(start, s.node_a_id, s.node_b_id), s.length_mm);
const xs = [...start.values()].map((n) => n.at.x);
near((Math.min(...xs) + Math.max(...xs)) / 2, 2000);
assert.ok([...start.values()].every((n) => !n.placed));

// Ubicar uno: lo que cuelga de él lo sigue; otro ya ubicado queda en su lugar.
const placed = carLayout({ ...view, nodes: { 1: [100, 900], 2: [700, 500], 4: [3000, 1800] } }, tree, free);
assert.deepEqual(placed.get(2), { at: { x: 700, y: 500 }, placed: true });
assert.deepEqual(placed.get(3), { at: { x: 1000, y: 500 }, placed: false });
assert.deepEqual(placed.get(4)!.at, { x: 3000, y: 1800 });
// Con la raíz sin ubicar, lo ubicado no se corre al centrar lo demás.
const partial = carLayout({ ...view, nodes: { 2: [700, 500] } }, tree, free);
assert.deepEqual([partial.get(2)!.at, partial.get(3)!.at], [{ x: 700, y: 500 }, { x: 1000, y: 500 }]);
near(partial.get(1)!.at.x, 2000);

// Medir: por dónde dobla cuenta. Falta o sobra largo solo si la diferencia se nota.
const route = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }];
near(routeLength(route), 1000);
assert.equal(spareLength(1000, 1005), 0);
assert.equal(spareLength(800, 1000), -200);
assert.equal(spareLength(1200, 1000), 200);
assert.equal(suggestedLength(1000.2), 1000);
assert.equal(suggestedLength(1001), 1010);

// Un arnés de tramos cortos se dibuja más grande; un tramo suelto distinto no cambia nada.
assert.ok(carPxPerMm([200, 150, 300, 100]) > carPxPerMm([900, 1200, 700]));
assert.equal(carPxPerMm([900, 1200, 700]), carPxPerMm([900, 1200, 700, 50]));
assert.ok(carPxPerMm([]) > 0);

// Partir un tramo en el plano: en la mitad de lo que mide, con los dobleces de cada lado.
assert.deepEqual(splitRoute(route), { at: { x: 500, y: 0 }, before: [], after: [{ x: 600, y: 0 }] });
assert.deepEqual(splitRoute([{ x: 0, y: 0 }, { x: 10, y: 0 }]), { at: { x: 5, y: 0 }, before: [], after: [] });

// El dibujo: esquinas redondeadas, de punta a punta, y nunca más largo que lo que mide.
const drawn = roundedPath(route, 40);
assert.deepEqual([drawn.points[0].x, drawn.points[0].y], [0, 0]);
assert.deepEqual([drawn.points.at(-1)!.x, drawn.points.at(-1)!.y], [600, 400]);
assert.ok(pathLength(drawn.points) < 1000 && pathLength(drawn.points) > 960);
assert.doesNotMatch(roundedPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }], 40).d, /NaN/);

{
  const seg = { id: 1, node_a_id: 1, node_b_id: 2, length_mm: 1000 } as ProjectData["segments"][number];
  const halves = { segments: [{ ...seg, node_b_id: 3 }, { ...seg, id: 2, node_a_id: 3 }], project: { car_view: { ...view, nodes: { 1: [0, 0], 2: [600, 400] } } } } as unknown as ProjectData;
  const cut = splitOnCar(halves, seg, [[600, 0]], 3).project.car_view;
  assert.deepEqual([cut.nodes[3], cut.routes], [[500, 0], { 2: [[600, 0]] }]);
  // Con una punta sin ubicar, el breakout tampoco queda ubicado.
  const loose = { ...halves, project: { car_view: { ...view, nodes: { 1: [0, 0] } } } } as unknown as ProjectData;
  assert.equal(splitOnCar(loose, seg, [], 3), loose);
}

// Ediciones: se guardan en mm enteros, y lo que se borra del arnés no deja rastros para el que tome su número.
let project = { nodes: [{ id: 1 }, { id: 2 }], segments, project: { car_view: view } } as unknown as ProjectData;
project = setRoute(placeNode(placeNode(project, 1, { x: 10.4, y: 20.6 }), 9, { x: 1, y: 1 }), 2, [{ x: 5.2, y: 6 }]);
assert.deepEqual(project.project.car_view.nodes, { 1: [10, 21], 9: [1, 1] });
assert.deepEqual(project.project.car_view.routes, { 2: [[5, 6]] });
const pruned = pruneCarView({ ...project, segments: [] }).project.car_view;
assert.deepEqual([pruned.nodes, pruned.routes], [{ 1: [10, 21] }, {}]);
assert.deepEqual(setRoute(project, 2, []).project.car_view.routes, {});
assert.deepEqual(clearPlacement(project).project.car_view, { ...view, nodes: {}, routes: {} });

// La escala que dice un PDF: la del plano, no una hora ni una proporción suelta.
assert.equal(writtenScale("Corolla Cross TC2000 - vista superior - escala 1:11 en A3 (imprimir al 100 %)"), 11);
assert.equal(writtenScale("14:30\nScale: 1/12.5"), 12.5);
assert.equal(writtenScale("hoja 1 de 2\n1 : 20"), 20);
assert.equal(writtenScale("11:10 31:45 1:1"), null);
assert.equal(writtenScale("sin escala"), null);

console.log("car view: ok");
