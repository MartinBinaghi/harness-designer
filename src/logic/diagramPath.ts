/**
 * Por dónde va cada tramo del diagrama de armado: una curva que sale del
 * breakout siguiendo el tronco (como un mazo de verdad, que no dobla de golpe)
 * y llega derecha a la parte de atrás del conector. Sobre la curva se apoyan el
 * tubo, los boots y los cables trenzados.
 *
 * La curva se guarda relativa a su comienzo: al mover una rama entera, sus
 * tramos son las mismas curvas en otro lugar y no hay que volver a dibujarlas.
 * Sin React; chequeo en tests/diagramPath.test.ts.
 */

export type XY = { x: number; y: number };
export type Size = { w: number; h: number };

/** Una punta del tramo. */
export interface PathEnd {
  at: XY;
  /** Hacia dónde sale (versor). */
  out: XY;
  /** Píxeles que va derecho antes de doblar: donde entran la pieza de la punta y el largo del tramo. */
  lead: number;
  /** Ese trecho no se acorta aunque falte lugar: los tramos que pasan por un mismo boot lo comparten. */
  fixedLead?: boolean;
}

export const minus = (a: XY, b: XY): XY => ({ x: a.x - b.x, y: a.y - b.y });
export const plus = (a: XY, b: XY, times = 1): XY => ({ x: a.x + b.x * times, y: a.y + b.y * times });
export const dot = (a: XY, b: XY) => a.x * b.x + a.y * b.y;
const opposite = (v: XY): XY => ({ x: -v.x, y: -v.y });
const unit = (v: XY): XY => {
  const len = Math.hypot(v.x, v.y);
  return len > 1e-6 ? { x: v.x / len, y: v.y / len } : { x: 1, y: 0 };
};

/** Lo que va derecho un tramo al llegar a su nodo: lo que ocupa el texto de su largo. */
export const LEAD = 100;

/** Horizontal o vertical, lo que más se parezca (horizontal salvo que sea casi vertical: el acomodo va por columnas). */
export const snapped = (v: XY): XY => (Math.abs(v.y) > 3 * Math.abs(v.x) ? { x: 0, y: Math.sign(v.y) } : { x: v.x < 0 ? -1 : 1, y: 0 });

/** Una rama sigue al tronco (`trunk`: hacia dónde va) o, si vuelve hacia atrás, sale al revés. */
export const branchOut = (toward: XY, trunk: XY): XY => (dot(toward, trunk) < 0 ? opposite(trunk) : trunk);

/** Los tramos que salen juntos por el boot de un breakout, todos hacia donde va la mayoría (`toward`: hacia dónde va cada uno). */
export const bootOut = (toward: XY[], trunk: XY): XY =>
  toward.reduce((sum, v) => sum + (dot(v, trunk) < 0 ? -1 : 1), 0) >= 0 ? trunk : opposite(trunk);

/** El lado de un bloque (conector o masa) que mira al otro nodo. */
export const blockOut = (toOther: XY, size: Size): XY =>
  Math.abs(toOther.x) > size.w / 2 + 12 ? { x: Math.sign(toOther.x), y: 0 } : { x: 0, y: toOther.y < 0 ? -1 : 1 };

/** Punta en un bloque: en el medio del lado `out`. */
export const blockEnd = (center: XY, size: Size, out: XY): PathEnd => ({
  at: { x: center.x + (out.x * size.w) / 2, y: center.y + (out.y * size.h) / 2 },
  out,
  lead: LEAD,
});

/** Punta en un breakout: el tramo que llega (`trunk`) trae su largo escrito; las ramas doblan enseguida. */
export const hubEnd = (at: XY, out: XY, trunk: boolean): PathEnd => ({ at, out, lead: trunk ? LEAD * 0.8 : 0 });

/** Punta en el boot de un breakout: derecho todo su largo, igual para todos los que pasan por él. */
export const bootEnd = (at: XY, out: XY, length: number): PathEnd => ({ at, out, lead: length, fixedLead: true });

/** La curva de un tramo, relativa a su comienzo: derecho hasta `p0`, Bézier cúbica hasta `p3`, y derecho hasta `end`. */
export interface SegmentCurve {
  p0: XY;
  p1: XY;
  p2: XY;
  p3: XY;
  end: XY;
}

/** Lo que se aparta una curva que sale para atrás, para no volver por encima de su propio conector y de su nombre. */
const DETOUR = 170;

/** Si la punta mira para el lado contrario al otro nodo (`toOther`), cuánto se abre hacia el costado: más, cuanto más en línea están. */
function detour(out: XY, toOther: XY): XY {
  const back = -dot(toOther, out);
  if (back <= 0) return { x: 0, y: 0 };
  const side = { x: Math.abs(out.y), y: Math.abs(out.x) };
  const across = dot(toOther, side);
  const amount = Math.max(0, Math.min(DETOUR - Math.abs(across), back * 0.8)) * (across < 0 ? -1 : 1);
  return { x: side.x * amount, y: side.y * amount };
}

export function segmentCurve(a: PathEnd, b: PathEnd): SegmentCurve {
  const end = minus(b.at, a.at);
  // El trecho derecho nunca se come más del 45 % de lo que hay para avanzar: el resto es para doblar.
  const leadOf = ({ lead, out, fixedLead }: PathEnd, toOther: XY) => (fixedLead ? lead : Math.min(lead, Math.max(0, dot(toOther, out)) * 0.45));
  const p0 = plus({ x: 0, y: 0 }, a.out, leadOf(a, end));
  const p3 = plus(end, b.out, leadOf(b, opposite(end)));
  const span = minus(p3, p0);
  const distance = Math.hypot(span.x, span.y);
  const reach = (out: XY) => Math.max(Math.abs(dot(span, out)) * 0.55, Math.min(distance * 0.35, 60));
  return {
    p0,
    p1: plus(plus(p0, a.out, reach(a.out)), detour(a.out, span)),
    p2: plus(plus(p3, b.out, reach(b.out)), detour(b.out, opposite(span))),
    p3,
    end,
  };
}

// Nodos y pesos de Gauss-Legendre (8 puntos): el largo de la curva con error despreciable y pocas cuentas.
const GAUSS = [
  [0.1834346424956498, 0.362683783378362],
  [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745],
  [0.9602898564975363, 0.1012285362903763],
];

export function curveLength({ p0, p1, p2, p3, end }: SegmentCurve): number {
  const speed = (t: number) => {
    const u = 1 - t;
    const d = (k: "x" | "y") => 3 * (u * u * (p1[k] - p0[k]) + 2 * u * t * (p2[k] - p1[k]) + t * t * (p3[k] - p2[k]));
    return Math.hypot(d("x"), d("y"));
  };
  // En dos mitades: una curva en S tiene una inflexión en el medio.
  let curve = 0;
  for (const half of [0.25, 0.75]) for (const [node, weight] of GAUSS) curve += (weight / 4) * (speed(half - node / 4) + speed(half + node / 4));
  return Math.hypot(p0.x, p0.y) + curve + Math.hypot(end.x - p3.x, end.y - p3.y);
}

const n = (value: number) => String(Math.round(value * 10) / 10);
const at = (p: XY) => `${n(p.x)} ${n(p.y)}`;

/** La curva como trazo de SVG. */
export const curveD = ({ p0, p1, p2, p3, end }: SegmentCurve) => `M0 0L${at(p0)}C${at(p1)} ${at(p2)} ${at(p3)}L${at(end)}`;

/** Un punto de la curva: a qué distancia del comienzo está y hacia dónde va. */
export interface PathPoint extends XY {
  s: number;
  tangent: XY;
}

/** Un tramo listo para dibujar, relativo a su comienzo: su trazo de SVG y los puntos por los que pasa. */
export interface DrawnPath {
  d: string;
  points: PathPoint[];
}

const CURVE_STEPS = 40;

/** Cada punto con su distancia al comienzo y hacia dónde va. */
function measured(points: XY[]): PathPoint[] {
  let s = 0;
  return points.map((p, i) => {
    if (i > 0) s += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    return { ...p, s, tangent: unit(minus(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])) };
  });
}

/** La curva en puntos seguidos, para ubicar cosas encima de ella. */
export function sampleCurve({ p0, p1, p2, p3, end }: SegmentCurve): PathPoint[] {
  const points: XY[] = [{ x: 0, y: 0 }];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    points.push({ x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x, y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y });
  }
  points.push(end);
  return measured(points);
}

export const drawnCurve = (curve: SegmentCurve): DrawnPath => ({ d: curveD(curve), points: sampleCurve(curve) });

/** Un recorrido de punto a punto (en el plano del auto), con las esquinas redondeadas. Empieza en 0, 0. */
export function roundedPath(corners: XY[], radius: number): DrawnPath {
  const points: XY[] = [corners[0]];
  let d = `M${at(corners[0])}`;
  for (let i = 1; i < corners.length - 1; i++) {
    const [before, corner, after] = [corners[i - 1], corners[i], corners[i + 1]];
    const [back, ahead] = [minus(before, corner), minus(after, corner)];
    // La vuelta nunca se come más de la mitad de cada pedazo: la otra es de la esquina de al lado.
    const reach = Math.min(radius, Math.hypot(back.x, back.y) / 2, Math.hypot(ahead.x, ahead.y) / 2);
    const [from, to] = [plus(corner, unit(back), reach), plus(corner, unit(ahead), reach)];
    d += `L${at(from)}Q${at(corner)} ${at(to)}`;
    for (let step = 0; step <= 6; step++) {
      const t = step / 6;
      const u = 1 - t;
      points.push({ x: u * u * from.x + 2 * u * t * corner.x + t * t * to.x, y: u * u * from.y + 2 * u * t * corner.y + t * t * to.y });
    }
  }
  const last = corners[corners.length - 1];
  points.push(last);
  return { d: `${d}L${at(last)}`, points: measured(points) };
}

export const pathLength = (path: PathPoint[]) => path[path.length - 1].s;

/** Los puntos a las distancias pedidas, que van de menor a mayor: se recorre la curva una sola vez. */
function walk(path: PathPoint[], distances: number[]): PathPoint[] {
  let i = 1;
  return distances.map((s) => {
    while (i < path.length - 1 && path[i].s < s) i++;
    const [a, b] = [path[i - 1], path[i]];
    const t = b.s > a.s ? Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))) : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s, tangent: unit({ x: a.tangent.x + (b.tangent.x - a.tangent.x) * t, y: a.tangent.y + (b.tangent.y - a.tangent.y) * t }) };
  });
}

/** El punto a `s` píxeles del comienzo, sobre la curva. */
export const pointAt = (path: PathPoint[], s: number): PathPoint => walk(path, [s])[0];

const toD = (points: XY[]) => points.map((p, i) => `${i === 0 ? "M" : "L"}${at(p)}`).join("");
const evenly = (from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);

/** Un pedazo de la curva, entre dos distancias. */
export const pieceD = (path: PathPoint[], from: number, to: number) => toD(walk(path, evenly(from, to, 8)));

/** Corrido `offset` píxeles hacia un costado. */
const beside = (p: PathPoint, offset: number): XY => ({ x: p.x - p.tangent.y * offset, y: p.y + p.tangent.x * offset });

/** Una funda que se afina siguiendo la curva: un boot con la boca (`mouth`) en la distancia `from` y la punta (`tip`) en `to`. */
export function taperD(path: PathPoint[], from: number, to: number, mouth: number, tip: number): string {
  const steps = 14;
  const points = walk(path, evenly(Math.min(from, to), Math.max(from, to), steps)).map((p, i) => {
    const t = from < to ? i / steps : 1 - i / steps;
    // Derecho en la boca, y después se afina con una curva suave, como un boot moldeado.
    const ease = t < 0.3 ? 0 : (1 - Math.cos(((t - 0.3) / 0.7) * Math.PI)) / 2;
    return { p, half: (mouth + (tip - mouth) * ease) / 2 };
  });
  return `${toD([...points.map(({ p, half }) => beside(p, half)), ...points.reverse().map(({ p, half }) => beside(p, -half))])}Z`;
}

/**
 * Los cables de un mazo trenzado: cada uno es una hélice vista de costado, y de
 * ella se dibuja lo que queda adelante. Devuelve el trazo de cada cable.
 */
export function strandsD(path: PathPoint[], count: number, radius: number, pitch: number): string[] {
  const length = pathLength(path);
  // Doce puntos por vuelta alcanzan para que se vea redonda.
  const frames = walk(path, evenly(0, length, Math.max(8, Math.ceil((length / pitch) * 12))));
  return Array.from({ length: count }, (_, strand) => {
    const parts: string[] = [];
    let drawing = false;
    for (const p of frames) {
      const angle = 2 * Math.PI * (p.s / pitch + strand / count);
      if (Math.cos(angle) < -0.12) {
        drawing = false;
        continue;
      }
      parts.push(drawing ? "L" : "M", at(beside(p, radius * Math.sin(angle))));
      drawing = true;
    }
    return parts.join("");
  });
}
