import type { ConnectorDef } from "../model/library.ts";
import { ROW_HEIGHT } from "./diagramLayout.ts";
import { connectorFamily, faceWidth, type ConnectorFace } from "./connectorFace.ts";

/**
 * Un conector como se ve apoyado en la mesa, desde arriba, con la traba a la
 * vista: es lo que muestra el diagrama de armado. El ancho sale de su cara
 * (connectorFace.ts), así uno de 6 vías se ve más ancho que uno de 2; el resto
 * son las formas de cada familia, proporcionadas: un dibujo para reconocerlo, no
 * un plano.
 *
 * Coordenadas en mm, acostado: x va desde donde entran los cables (0) hasta la
 * cara de acople (`length`); y, centrado. Sin React; chequeo en
 * tests/connectorSilhouette.test.ts.
 */

/** De qué está hecha cada parte (los colores, en diagram.css). */
export type SilhouetteTone = "body" | "dark" | "latch" | "lock" | "metal" | "shine" | "line";

export interface SilhouettePart {
  tone: SilhouetteTone;
  d: string;
}

export interface Silhouette {
  material: "grey" | "black" | "yellow" | "metal" | "unknown";
  length: number;
  width: number;
  /** Ancho de la parte de atrás, sobre la que va el boot o el termo con adhesivo. */
  back: number;
  parts: SilhouettePart[];
}

const n = (value: number) => String(Math.round(value * 100) / 100);

/** Rectángulo de x0 a x1 y ancho `w`, centrado en `y`, con esquinas redondeadas. */
function box(tone: SilhouetteTone, x0: number, x1: number, w: number, r = 0.8, y = 0): SilhouettePart {
  const c = Math.min(r, (x1 - x0) / 2, w / 2);
  const [left, right, top, bottom] = [x0, x1, y - w / 2, y + w / 2];
  const corner = (x: number, yy: number) => `A${n(c)} ${n(c)} 0 0 1 ${n(x)} ${n(yy)}`;
  return {
    tone,
    d: `M${n(left + c)} ${n(top)}H${n(right - c)}${corner(right, top + c)}V${n(bottom - c)}${corner(right - c, bottom)}H${n(left + c)}${corner(left, bottom - c)}V${n(top + c)}${corner(left + c, top)}Z`,
  };
}

/** Rayas a lo ancho (sellos, rosca). */
const across = (xs: number[], w: number): SilhouettePart => ({ tone: "line", d: xs.map((x) => `M${n(x)} ${n(-w / 2)}V${n(w / 2)}`).join("") });

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

const steps = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));

/** El ancho, solo si no es el de su cara. */
type Shape = Omit<Silhouette, "width"> & { width?: number };

/** Deutsch DT, DTM y DTP. La hembra es la ficha, con la traba y la cuña naranja; el macho, el receptáculo, con la ventana donde engancha. */
function deutsch(w: number, female: boolean, sideLatches: boolean): Shape {
  const back = w * 0.84;
  const rear = [box("body", 0, 12, back, 1.5), across([3, 5.5, 8], back - 2)];
  // Con la traba a los costados (DT de 12 vías), una de cada lado.
  const latches = sideLatches ? [-w / 2, w / 2] : [0];
  const latchW = sideLatches ? 4 : Math.min(8, w * 0.46);
  if (!female) {
    const windows = latches.map((y) => box("dark", 22, 28, latchW, 0.6, y * 0.82));
    return { material: "grey", length: 38, back, parts: [...rear, box("body", 12, 38, w, 1.5), box("body", 10, 13.5, w * 1.14, 1), ...windows] };
  }
  const arms = latches.flatMap((y) => [box("latch", 13, 28, latchW, 1.2, y), box("shine", 14.5, 16.5, latchW * 0.7, 0.4, y)]);
  return { material: "grey", length: 35, back, parts: [...rear, box("lock", 27, 35, w * 0.74, 1), box("body", 10, 30, w, 1.8), ...arms] };
}

/** Fichas de plástico negro con la traba arriba (Superseal, VAG, Kompakt, GT 150, lambda): cuerpo, traba y sello del frente. */
function plasticPlug(w: number, female: boolean, length: number, round: number): Shape {
  const back = w * 0.82;
  const mid = length * 0.26;
  const rear = [box("body", 0, mid + 2, back, 1.5), across([2.5, 4.5], back - 2)];
  const latchW = Math.min(9, w * 0.42);
  if (!female) return { material: "black", length, back, parts: [...rear, box("body", mid, length, w, round), box("latch", length * 0.55, length * 0.68, latchW, 0.8)] };
  return {
    material: "black",
    length,
    back,
    parts: [...rear, box("dark", length - 8, length, w * 0.8, 1.2), box("body", mid, length - 4, w, round), box("latch", mid + 2, length - 5.5, latchW, 1.2), box("shine", mid + 3.2, mid + 5.4, latchW * 0.7, 0.4)],
  };
}

/** Mini Timer (Bosch/AMP Junior): la reconoce el alambre que la traba, que la cruza y vuelve por los costados. */
function miniTimer(w: number): Shape {
  const back = w * 0.78;
  const wire = w * 1.08;
  return {
    material: "black",
    length: 31,
    back,
    parts: [
      box("body", 0, 10, back, 2),
      across([2.5, 4.8, 7.1], back - 2),
      box("dark", 23, 31, w * 0.84, 0.8),
      box("body", 8, 27, w, 1),
      box("metal", 11, 20, 1.3, 0.4, -wire / 2),
      box("metal", 11, 20, 1.3, 0.4, wire / 2),
      box("metal", 18.8, 20.4, wire + 1.3, 0.6),
    ],
  };
}

/** Conectores de ECU de muchas vías (Superseal 1.0, Marelli SRG): una caja ancha con la palanca que la traba. */
function ecuPlug(w: number): Shape {
  const back = w * 0.9;
  return {
    material: "black",
    length: 36,
    back,
    parts: [box("body", 0, 10, back, 2), box("dark", 28, 36, w * 0.9, 1), box("body", 7, 31, w, 1.5), box("latch", 13, 19, w * 0.96, 1.5), box("shine", 14.8, 17.2, w * 0.3, 0.6)],
  };
}

/** Termocupla miniatura: chata y amarilla, con sus dos tornillos; el macho, con las patas. */
function thermocouple(w: number, female: boolean): Shape {
  const back = w * 0.6;
  const blades = female ? [] : [box("metal", 25, 35, 2.4, 0.3, -w * 0.24), box("metal", 25, 35, 3.2, 0.3, w * 0.24)];
  const screws = [-1, 1].map((side): SilhouettePart => ({ tone: "metal", d: circle(17, side * w * 0.24, 1.9) }));
  return { material: "yellow", length: female ? 27 : 35, back, parts: [...blades, box("body", 0, 9, back, 2), box("body", 5, 27, w, 2.5), ...screws] };
}

/**
 * Circulares (MIL-DTL-26482, MIL-DTL-38999, Deutsch Autosport): atrás la rosca
 * del adaptador; adelante, la tuerca moleteada de la ficha o la brida y el
 * barril del receptáculo.
 */
function circular(insert: number, plug: boolean, black: boolean): Shape {
  const w = insert * 1.28;
  const back = w * 0.74;
  // La luz sobre un cilindro: una banda a lo largo, apenas arriba del eje.
  const shine = (x0: number, x1: number, d: number) => box("shine", x0, x1, d * 0.14, 0.4, -d * 0.2);
  const rear = [box("body", 0, 11, back, 0.6), across(steps(1.6, 8.6, 6), back), shine(0.8, 10.2, back)];
  const material = black ? "black" : "metal";
  if (plug) {
    const turn = steps(-0.42, 0.42, 9).map((t) => (Math.sin(t * Math.PI) * w) / 2);
    const knurl: SilhouettePart = { tone: "line", d: turn.map((y) => `M14.5 ${n(y)}H26.5`).join("") };
    return { material, width: w, length: 30, back, parts: [...rear, box("body", 25, 30, w * 0.86, 0.6), box("body", 10, 15, w * 0.86, 0.6), box("body", 13, 28, w, 1.2), knurl, shine(13.8, 27.2, w)] };
  }
  const barrel = w * 0.84;
  const pins = [-1, 1].map((side) => box("body", 24, 26.4, 1.8, 0.8, (side * barrel) / 2));
  return { material, width: w, length: 29, back, parts: [...rear, ...pins, box("body", 10, 29, barrel, 0.8), box("body", 13, 16, w * 1.14, 0.5), shine(17, 28, barrel)] };
}

/** Ojal: el barril que se crimpea y el anillo. */
export const RING: Silhouette = {
  material: "metal",
  length: 24,
  width: 13,
  back: 5.6,
  parts: [box("body", 0, 12, 5.6, 0.8), across([3.5, 6], 5.6), { tone: "body", d: `${circle(17.5, 0, 6.5)}${circle(17.5, 0, 3.2)}` }],
};

/** Una ficha cualquiera: familia sin dibujo propio, o un extremo que todavía no tiene conector. */
function generic(w: number): Shape {
  const back = w * 0.84;
  return { material: "unknown", length: 30, back, parts: [box("body", 0, 10, back, 1.5), box("body", 8, 30, w, 1.5)] };
}

export const NO_PART: Silhouette = { ...generic(16), width: 16 };

/** ¿Ficha (con tuerca) o receptáculo? Lo dice el número de parte, no el género: hay fichas de pines y de sockets. */
function isPlug(partNumber: string | null): boolean {
  const pn = (partNumber ?? "").toUpperCase().replace(/\s/g, "");
  if (/^MS347/.test(pn)) return /^MS347[56]/.test(pn);
  if (/^MS27\d/.test(pn)) return /^MS27(467|473|484)/.test(pn);
  if (/^D38999\//.test(pn)) return /^D38999\/(26|46|47)/.test(pn);
  if (/^AS[0-9]/.test(pn)) return /^AS6/.test(pn);
  return true;
}

/** Más angosto que esto (mm) no se distinguen sus partes. */
const MIN_WIDTH = 12;

/** La silueta de un conector de la biblioteca; `face` es su cara dibujada, si la familia la tiene. */
export function connectorSilhouette(def: ConnectorDef, partNumber: string | null, face: ConnectorFace | null): Silhouette {
  const family = connectorFamily(def.series);
  if (family === "RING") return RING;
  // Sin cara dibujada: la medida de atrás si está cargada y, si no, algo acorde a la cantidad de vías.
  const own = face ? faceWidth(face) : (def.back_width_mm ?? def.back_diameter_mm ?? Math.min(45, 8 + 4.5 * Math.sqrt(def.cavities.length)));
  const w = Math.max(MIN_WIDTH, own);
  const female = def.gender === "female";
  const shape = () => {
    switch (family) {
      case "DT":
      case "DTM":
      case "DTP":
        return deutsch(w, female, face?.latch === "sides");
      case "SUPERSEAL":
        return plasticPlug(w, female, 33, 2.5);
      case "VAG":
      case "BAK":
      case "KOMPAKT":
      case "GT150":
        return plasticPlug(w, female, 30, 3.5);
      case "MINITIMER":
        return miniTimer(w);
      case "SUPERSEAL10":
      case "SRG":
        return ecuPlug(w);
      case "TC":
        return thermocouple(w, female);
      case "AS":
      case "MIL":
      case "MIL26482":
        return circular(w, isPlug(partNumber), family === "AS");
      default:
        return generic(w);
    }
  };
  return { width: w, ...shape() };
}

/** Píxeles por mm de los conectores en el diagrama: menos que esto no se reconocen. */
const PX_PER_MM = 1.6;
/** Tope, para que los muy anchos (ECU, con su brida) no pisen la fila de al lado: a escala, las filas son las mismas. */
const MAX_WIDTH_PX = ROW_HEIGHT - 10;

/** Píxeles por mm de un conector; a escala (`pxPerMm`), los mismos que su mazo. */
export const silhouetteScale = ({ width }: Silhouette, pxPerMm: number | null) =>
  Math.min(Math.max(PX_PER_MM, pxPerMm ?? 0), MAX_WIDTH_PX / width);
