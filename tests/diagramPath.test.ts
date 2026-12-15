// Chequeo de las curvas del diagrama de armado. Uso: pnpm test (todos) o node tests/<archivo>
import assert from "node:assert/strict";
import { blockEnd, blockOut, bootEnd, bootOut, branchOut, curveD, curveLength, hubEnd, LEAD, pathLength, pointAt, sampleCurve, segmentCurve, snapped, strandsD, taperD } from "../src/logic/diagramPath.ts";

const near = (a: number, b: number, eps = 0.5) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
// -0 y 0 son el mismo lado.
const same = (a: { x: number; y: number }, x: number, y: number) => assert.deepEqual([a.x + 0, a.y + 0], [x, y]);

// Hacia dónde sale cada punta.
const right = { x: 1, y: 0 };
const size = { w: 170, h: 60 };
same(snapped({ x: 50, y: 100 }), 1, 0);
same(snapped({ x: 10, y: 300 }), 0, 1); // casi vertical
same(branchOut({ x: 100, y: 500 }, right), 1, 0); // sigue el tronco
same(branchOut({ x: -100, y: 50 }, right), -1, 0); // vuelve hacia atrás
same(bootOut([{ x: 200, y: 0 }, { x: -50, y: 90 }, { x: 10, y: 400 }], right), 1, 0); // con la mayoría
same(bootOut([{ x: -200, y: 0 }, { x: -50, y: 90 }, { x: 10, y: 400 }], right), -1, 0);
same(blockOut({ x: -300, y: -300 }, size), -1, 0); // el lado que mira al breakout
same(blockOut({ x: 5, y: -300 }, size), 0, -1); // justo arriba

// De un breakout en (0,0) a un conector abajo a la derecha.
const hub = { x: 0, y: 0 };
const block = { x: 300, y: 300 };
const toBlock = blockEnd(block, size, { x: -1, y: 0 });
same(toBlock.at, 215, 300);
const curve = segmentCurve(hubEnd(hub, right, false), toBlock);
const path = sampleCurve(curve);
near(path[0].tangent.y, 0, 0.1);
near(path[path.length - 1].x, 215);
// El último trecho es derecho, a la altura del conector: ahí va el largo.
for (const back of [5, LEAD * 0.5, LEAD * 0.9]) near(pointAt(path, pathLength(path) - back).y, 300);
assert.ok(path.every((p, i) => i === 0 || p.s >= path[i - 1].s));
near(pointAt(path, 120).s, 120);
// El largo calculado es el de la curva dibujada.
near(curveLength(curve), pathLength(path), 1);

// La curva es relativa a su comienzo: corrida de lugar es la misma, y no hay que redibujarla.
const shifted = segmentCurve(hubEnd({ x: 70, y: -40 }, right, false), blockEnd({ x: 370, y: 260 }, size, { x: -1, y: 0 }));
assert.equal(curveD(shifted), curveD(curve));

// Boot de un breakout: todos sus tramos salen iguales los primeros 44 px, aunque uno vaya casi derecho para abajo.
for (const target of [block, { x: 10, y: 400 }]) {
  const boot = sampleCurve(segmentCurve(bootEnd(hub, right, 44), blockEnd(target, size, blockOut({ x: -target.x, y: -target.y }, size))));
  for (const s of [10, 30, 44]) {
    near(pointAt(boot, s).x, s);
    near(pointAt(boot, s).y, 0);
  }
}

// Puntas encimadas: sin NaN.
assert.ok(!/NaN/.test(taperD(sampleCurve(segmentCurve(hubEnd(hub, right, false), blockEnd(hub, size, right))), 0, 10, 20, 8)));
// Un boot en la otra punta es el mismo, dado vuelta: la boca en el conector.
assert.ok(!/NaN/.test(taperD(path, pathLength(path), pathLength(path) - 40, 20, 8)));
// Un trazo por cable, cada uno cortado donde pasa por detrás.
const strands = strandsD(path, 3, 5, 40);
assert.equal(strands.length, 3);
assert.ok(strands.every((d) => (d.match(/M/g) ?? []).length > 3));

console.log("diagram path: ok");
