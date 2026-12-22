/**
 * Contenido de las hojas que se imprimen o exportan (etapa 6): lista de corte,
 * hoja de pinout por conector y lista de etiquetas. Funciones puras sobre el
 * proyecto, la biblioteca y los largos de corte ya calculados (`calc_results`),
 * sin React, para chequearlas con tests/sheets.test.ts.
 */
import type { CableCutLength, CoveringCut, PinDestinations, SegmentDiameterInfo, WireCutLength } from "../model/calc";
import { devicePinName, partLabel, partNameAndNumber, type Library } from "../model/library.ts";
import { endLabel } from "./projectEdit.ts";
import { componentName, connectorName, groundName, pinName, spliceName } from "./names.ts";
import type { ConnectorInstance, ProjectData, WireEnd, WireInstance } from "../model/project";

export type CutSort = "pin" | "type" | "length";
/** Bloques de la lista de corte: por conector, o por los dos puntos que une el cable ("X1 ↔ X3"). */
export type CutGrouping = "connector" | "pair";

export interface CutRow {
  wireId: number;
  id: string;
  fn: string;
  wireType: string;
  color: string;
  from: string;
  to: string;
  withTwistMm: number;
  marginPct: number;
  cutMm: number;
  /** Largo de corte puesto a mano (sin margen). */
  manual: boolean;
  twist: string | null;
  /** Conector bajo el que va el cable en la lista de corte (ver `cutGroupConnector`). */
  connectorId: number | null;
  /** Vía del cable en ese conector ("" si no tiene), para ordenar por pin. */
  pin: string;
  /** Si el renglón es un cable comprado (WC1): sus conductores, que van debajo; si no, vacío. */
  conductors: CutConductor[];
}

/** Un conductor de un cable comprado en la lista de corte (se corta con el cable). */
export interface CutConductor {
  wireId: number;
  id: string;
  fn: string;
  color: string;
  from: string;
  to: string;
}

export interface CutGroup {
  /** Clave del bloque (única en la lista). */
  key: string;
  /** El conector del bloque, en la lista por conector (lleva su termo); null en "Other" y en la lista por par. */
  connectorId: number | null;
  title: string;
  rows: CutRow[];
}

export interface WireTotal {
  wireType: string;
  count: number;
  meters: number;
}

export interface PinRow {
  pin: string;
  fn: string;
  goesTo: string;
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Función del cable: el nombre específico, o el tipo de señal si no tiene. */
export function wireFunction(library: Library, wire: WireInstance): string {
  return wire.specific_name || library.signal_types.find((t) => t.id === wire.signal_type_id)?.name || "—";
}

/** "22 AWG M22759/32" (o el número de parte si no es un cable de la biblioteca). */
export function wireType(library: Library, wire: WireInstance): string {
  const def = library.wire_defs.find((d) => d.part_id === wire.library_part_id);
  return [def?.gauge, def?.spec].filter(Boolean).join(" ") || partLabel(library, wire.library_part_id);
}

const connectorOf = (project: ProjectData, end: WireEnd) =>
  end.kind === "cavity" ? (project.connector_instances.find((c) => c.cavities.some((cav) => cav.id === end.cavity_assignment_id))?.id ?? null) : null;

/**
 * Conector bajo el que va un cable en la lista de corte: el del extremo que no
 * es el conector principal (el cable X1:1 → X2:1 va con X2), o el del extremo A
 * si ninguno es el principal. Cada cable aparece una sola vez, para no cortarlo
 * dos veces. Sin conector en ningún extremo (splice a masa, por ejemplo): null.
 */
export function cutGroupConnector(project: ProjectData, wire: WireInstance): number | null {
  const ends = [connectorOf(project, wire.end_a), connectorOf(project, wire.end_b)].filter((id): id is number => id !== null);
  const main = project.project.main_connector_instance_id;
  return ends.find((id) => id !== main) ?? ends[0] ?? null;
}

/** La vía del cable en el conector de su bloque. */
function groupPin(project: ProjectData, wire: WireInstance): string {
  const connectorId = cutGroupConnector(project, wire);
  const connector = project.connector_instances.find((c) => c.id === connectorId);
  for (const end of [wire.end_a, wire.end_b]) {
    const cav = connector?.cavities.find((c) => end.kind === "cavity" && c.id === end.cavity_assignment_id);
    if (cav) return cav.cavity_id;
  }
  return "";
}

/**
 * Lista de corte (plan 8.1): un renglón por cable, ordenada por pin del
 * conector de su bloque, por tipo de cable y color (para cortar de corrido del
 * mismo rollo: Martin, un rollo es de un color) o por largo. Los cables de un grupo
 * de trenzado quedan juntos, donde aparece el primero. Un cable comprado (par
 * trenzado, multipolar) va en un solo renglón, con el largo que calcula el
 * núcleo (`cableCuts`) y sus conductores debajo: se corta una vez.
 */
export function cutListRows(project: ProjectData, library: Library, cuts: WireCutLength[], cableCuts: CableCutLength[], sort: CutSort): CutRow[] {
  const twistOf = new Map(project.twist_groups.flatMap((g) => g.wire_instance_ids.map((id) => [id, g.name] as const)));
  const wireRows = cuts.flatMap((cut): { row: CutRow; cableId: number | null }[] => {
    const wire = project.wire_instances.find((w) => w.id === cut.wire_id);
    if (!wire) return [];
    const row: CutRow = {
      wireId: wire.id,
      id: wire.short_id,
      fn: wireFunction(library, wire),
      wireType: wireType(library, wire),
      color: colorWord(wire.color || library.wire_defs.find((d) => d.part_id === wire.library_part_id)?.color || null),
      from: cutEndLabel(project, library, wire.end_a),
      to: cutEndLabel(project, library, wire.end_b),
      withTwistMm: cut.length_with_twist_mm,
      marginPct: cut.margin_pct,
      cutMm: cut.cut_length_mm,
      manual: cut.manual,
      twist: twistOf.get(wire.id) ?? null,
      connectorId: cutGroupConnector(project, wire),
      pin: groupPin(project, wire),
      conductors: [],
    };
    return [{ row, cableId: wire.cable_instance_id }];
  });
  // Los conductores de cada cable comprado, en el lugar del primero.
  const rows: CutRow[] = [];
  const members = new Map<number, CutRow[]>();
  for (const { row, cableId } of wireRows) {
    if (cableId === null || !project.cable_instances.some((c) => c.id === cableId)) rows.push(row);
    else if (members.has(cableId)) members.get(cableId)!.push(row);
    else {
      members.set(cableId, [row]);
      rows.push(row);
    }
  }
  for (const [cableId, list] of members) {
    const cable = project.cable_instances.find((c) => c.id === cableId)!;
    // Recorrido y margen del conductor más largo, que es el que da el largo del cable.
    const longest = list.reduce((a, b) => (b.cutMm > a.cutMm ? b : a));
    const merged: CutRow = {
      ...longest,
      wireId: list[0].wireId,
      id: cable.short_id,
      fn: [...new Set(list.map((r) => r.fn))].join(" / "),
      color: list.map((r) => r.color).join(" / "),
      from: "",
      to: "",
      cutMm: cableCuts.find((c) => c.cable_id === cableId)?.cut_length_mm ?? longest.cutMm,
      connectorId: list[0].connectorId,
      pin: list.map((r) => r.pin).sort(natural)[0] ?? "",
      conductors: list.map((r) => ({ wireId: r.wireId, id: r.id, fn: r.fn, color: r.color, from: r.from, to: r.to })),
    };
    rows[rows.indexOf(list[0])] = merged;
  }
  const byLength = (a: CutRow, b: CutRow) => b.cutMm - a.cutMm;
  rows.sort(
    sort === "pin"
      ? (a, b) => natural(a.pin, b.pin)
      : sort === "type"
        ? (a, b) => natural(a.wireType, b.wireType) || natural(a.color, b.color) || byLength(a, b)
        : byLength,
  );
  // Trenzados juntos: cuando aparece el primer cable de un grupo, entran todos sus cables.
  const out: CutRow[] = [];
  const placed = new Set<string>();
  for (const row of rows) {
    if (row.twist === null) out.push(row);
    else if (!placed.has(row.twist)) {
      placed.add(row.twist);
      out.push(...rows.filter((r) => r.twist === row.twist));
    }
  }
  return out;
}

/** "X9:A6 OUT11": el extremo, con el nombre del pin si es el conector de un dispositivo. */
function cutEndLabel(project: ProjectData, library: Library, end: WireEnd): string {
  const label = sheetEndLabel(project, end);
  if (end.kind !== "cavity") return label;
  const connector = project.connector_instances.find((c) => c.cavities.some((cav) => cav.id === end.cavity_assignment_id));
  const cav = connector?.cavities.find((c) => c.id === end.cavity_assignment_id);
  const pinName = connector && cav ? devicePinName(library, connector.device_connector_id, cav.cavity_id) : null;
  return pinName ? `${label} ${pinName}` : label;
}

/** Un extremo en las hojas: el suelto, "loose at INTERCO" (el nodo por lo que tiene, no "node 3 · Connector end"). */
function sheetEndLabel(project: ProjectData, end: WireEnd): string {
  return end.kind === "loose" && end.node_id !== null ? `loose at ${nodeName(project, end.node_id)}` : endLabel(project, end);
}

/**
 * Con qué enchufa un conector de interconexión, para el diagrama y las hojas:
 * "⇄ Adquisición · ADQ. Chassis" (lo escrito en "mates with"), o "⇄ other
 * harness" si todavía no se escribió; null si no es de interconexión.
 */
export function matesWith(connector: ConnectorInstance): string | null {
  if (!connector.is_interconnect) return null;
  return `⇄ ${connector.mates_with?.trim() || "other harness"}`;
}

/** Cómo se llama un nodo en las hojas: su conector, masa o splice; si no, "Breakout N" / "Node N". */
export function nodeName(project: ProjectData, nodeId: number): string {
  const connector = project.connector_instances.find((c) => c.node_id === nodeId);
  if (connector) return connectorName(connector);
  const ground = project.ground_points.find((g) => g.node_id === nodeId);
  if (ground) return groundName(ground);
  const splice = project.splice_instances.find((s) => s.node_id === nodeId);
  if (splice) return spliceName(splice);
  return `${project.nodes.find((n) => n.id === nodeId)?.kind === "breakout" ? "Breakout" : "Node"} ${nodeId}`;
}

export interface CoveringRow {
  segmentId: number;
  between: string;
  /** Medida nominal (3/16") o "none in library fits". */
  size: string;
  part: string;
  suggested: boolean;
  segmentMm: number;
  legsMm: number;
  overlapMm: number;
  cutMm: number;
}

/** Lista de corte de coberturas (plan 8.1): un tramo de termo por segmento con cables. */
export function coveringRows(project: ProjectData, library: Library, cuts: CoveringCut[]): CoveringRow[] {
  return cuts.flatMap((cut) => {
    const seg = project.segments.find((s) => s.id === cut.segment_id);
    if (!seg) return [];
    const def = library.covering_defs.find((c) => c.part_id === cut.library_part_id);
    return [{
      segmentId: seg.id,
      between: `${nodeName(project, seg.node_a_id)} – ${nodeName(project, seg.node_b_id)}`,
      size: def ? heatShrinkSize(def.supplied_diameter_mm) : "none in library fits",
      part: def ? partNameAndNumber(library, def.part_id) : "",
      suggested: cut.suggested,
      segmentMm: cut.segment_length_mm,
      legsMm: cut.legs_mm,
      overlapMm: cut.overlap_mm,
      cutMm: cut.cut_length_mm,
    }];
  });
}

/**
 * Lo que va en las puntas: boots (conector o breakout), moldes en T de los
 * breakouts y las piezas de termo con adhesivo (conector o breakout).
 */
export function terminationRows(project: ProjectData, library: Library): [where: string, what: string, part: string][] {
  const part = (id: number | null) => (id == null ? "not chosen" : partNameAndNumber(library, id));
  const adhesive = (id: number | null, lengthMm: number | null = null) => {
    const def = library.covering_defs.find((c) => c.part_id === id);
    const what = def ? `${heatShrinkSize(def.supplied_diameter_mm)} · ${part(id)}` : part(id);
    return lengthMm != null ? `${what} · cut ${lengthMm} mm` : what;
  };
  const rows: [string, string, string][] = [];
  for (const c of project.connector_instances) {
    const where = connectorName(c);
    if (c.termination === "boot_straight") rows.push([where, "Straight boot", part(c.termination_library_part_id)]);
    if (c.termination === "boot_90") rows.push([where, "90° boot", part(c.termination_library_part_id)]);
    const pieceMm = library.connector_defs.find((d) => d.part_id === c.library_part_id)?.adhesive_heatshrink_length_mm ?? null;
    if (c.termination === "adhesive_heatshrink") rows.push([where, "Adhesive heat-shrink", adhesive(c.termination_library_part_id, pieceMm)]);
  }
  for (const n of project.nodes) {
    if (n.termination === "t_mold") rows.push([nodeName(project, n.id), "T-mold", part(n.termination_library_part_id)]);
    if (n.termination === "boot_straight") rows.push([nodeName(project, n.id), "Straight boot", part(n.termination_library_part_id)]);
    if (n.termination === "adhesive_heatshrink") rows.push([nodeName(project, n.id), "Adhesive heat-shrink", adhesive(n.termination_library_part_id, n.adhesive_heatshrink_length_mm ?? null)]);
  }
  return rows;
}

/**
 * La lista de corte dividida por conector (en el orden de los conectores del
 * proyecto; "Other" al final), manteniendo el orden de `rows` dentro de cada
 * bloque. Un trenzado va entero al bloque de su primer cable.
 */
export function cutListGroups(project: ProjectData, rows: CutRow[]): CutGroup[] {
  const groupOfTwist = new Map<string, number | null>();
  const byConnector = new Map<number | null, CutRow[]>();
  for (const row of rows) {
    if (row.twist !== null && !groupOfTwist.has(row.twist)) groupOfTwist.set(row.twist, row.connectorId);
    const key = row.twist !== null ? groupOfTwist.get(row.twist)! : row.connectorId;
    byConnector.set(key, [...(byConnector.get(key) ?? []), row]);
  }
  const groups: CutGroup[] = project.connector_instances
    .filter((c) => byConnector.has(c.id))
    .map((c) => ({ key: `c${c.id}`, connectorId: c.id, title: connectorName(c), rows: byConnector.get(c.id)! }));
  if (byConnector.has(null)) groups.push({ key: "other", connectorId: null, title: "Other (splices, grounds, components)", rows: byConnector.get(null)! });
  return groups;
}

/** Un punto donde termina un cable, para agrupar por par: su clave, su orden en la lista y cómo se llama. */
function cutPlace(project: ProjectData, end: WireEnd): { key: string; order: number; title: string } {
  const main = project.project.main_connector_instance_id;
  const index = <T extends { id: number }>(list: T[], id: number | null) => list.findIndex((x) => x.id === id);
  const connector = (i: number) => {
    const c = project.connector_instances[i];
    return c && { key: `c${c.id}`, order: c.id === main ? -1 : i, title: connectorName(c) };
  };
  switch (end.kind) {
    case "cavity": {
      const c = connector(project.connector_instances.findIndex((x) => x.cavities.some((cav) => cav.id === end.cavity_assignment_id)));
      if (c) return c;
      break;
    }
    case "splice": {
      const s = project.splice_instances.find((x) => x.id === end.splice_id);
      if (s) return { key: `s${s.id}`, order: 10_000 + index(project.splice_instances, s.id), title: spliceName(s) };
      break;
    }
    case "ground": {
      const g = project.ground_points.find((x) => x.id === end.ground_point_id);
      if (g) return { key: `g${g.id}`, order: 20_000 + index(project.ground_points, g.id), title: groundName(g) };
      break;
    }
    case "component": {
      const k = project.component_instances.find((x) => x.id === end.component_instance_id);
      if (k) return { key: `k${k.id}`, order: 30_000 + index(project.component_instances, k.id), title: componentName(k) };
      break;
    }
    case "loose": {
      // Suelta en un nodo con conector (el pedal 2 de Martin): llega a ese conector aunque no se conecte.
      const c = connector(project.connector_instances.findIndex((x) => x.node_id === end.node_id));
      if (c) return c;
      return { key: `l${end.node_id}`, order: 40_000 + (end.node_id ?? 0), title: sheetEndLabel(project, end) };
    }
  }
  return { key: "none", order: 50_000, title: "—" };
}

/**
 * La lista de corte por tramo entre dos puntos (Martin: "todos los cables que
 * van de ECU A a Motor"): un bloque por par de extremos — conector, masa,
 * componente o punta suelta; suelta en el nodo de un conector cuenta como ese
 * conector (llega hasta él aunque no se conecte) —, sin importar el sentido
 * del cable. Una punta en
 * un splice cuenta como lo que hay del otro lado del splice (lo que dice
 * "Termina en" de la otra punta, `destinationOf`): el cable se corta de
 * conector a conector y la unión se hace después (Martin); si del otro lado hay
 * varios, el primero de la lista (el principal, o el primer conector): en un
 * splice X1 → X2 y X3 quedan los tramos "X1 ↔ X2" y "X1 ↔ X3", y el cable de
 * X1 al splice va en el primero. Sin nada del otro lado, queda el splice. Va primero el conector principal, después los
 * conectores en el orden del proyecto, y al final splices, masas, componentes y
 * puntas sueltas. Dentro de cada bloque se mantiene el orden de `rows`; un
 * trenzado va entero al bloque de su primer cable, y un cable comprado, al de
 * su renglón.
 */
export function cutPairGroups(project: ProjectData, rows: CutRow[], destinationOf: (cavityId: number) => PinDestinations | undefined = () => undefined): CutGroup[] {
  type Place = { key: string; order: number; title: string };
  // Una punta en un splice: lo que hay del otro lado, visto desde la otra punta.
  const side = (end: WireEnd, other: WireEnd): Place => {
    const own = cutPlace(project, end);
    if (end.kind !== "splice" || other.kind !== "cavity" || other.cavity_assignment_id === null) return own;
    const far = new Map<string, Place>();
    for (const e of destinationOf(other.cavity_assignment_id)?.ends ?? []) {
      const p = cutPlace(project, e);
      if (p.key !== "none") far.set(p.key, p);
    }
    if (far.size === 0) return own;
    return [...far.values()].sort((a, b) => a.order - b.order)[0];
  };
  const groupOfTwist = new Map<string, string>();
  const groups = new Map<string, CutGroup & { order: [number, number] }>();
  for (const row of rows) {
    const wire = project.wire_instances.find((w) => w.id === row.wireId);
    if (!wire) continue;
    const [a, b] = [side(wire.end_a, wire.end_b), side(wire.end_b, wire.end_a)].sort((x, y) => x.order - y.order);
    let key = `${a.key}|${b.key}`;
    if (row.twist !== null) {
      if (!groupOfTwist.has(row.twist)) groupOfTwist.set(row.twist, key);
      key = groupOfTwist.get(row.twist)!;
    }
    const group = groups.get(key) ?? { key, connectorId: null, title: `${a.title} ↔ ${b.title}`, rows: [], order: [a.order, b.order] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((x, y) => x.order[0] - y.order[0] || x.order[1] - y.order[1])
    .map(({ order: _order, ...g }) => g);
}

/** "orange/white" → ["orange", "white"]: el color de base y el de la raya (doble color). */
export function wireColors(color: string | null): string[] {
  return (color ?? "").split("/").map((c) => c.trim()).filter(Boolean).slice(0, 2);
}

/**
 * El color para comparar: sin mayúsculas ni espacios de más, así "RED", "red" y
 * "Red / White" contra "red/white" son el mismo color (en la leyenda, el filtro
 * y la lista de corte sin nombres).
 */
export function colorKey(color: string | null): string {
  return (color ?? "").split("/").map((c) => c.trim().toLowerCase()).filter(Boolean).join("/");
}

/** Tono del aislante de cada color, para dibujar los cables: los colores puros de la pantalla ("blue" = #00f) no parecen un cable. */
const INSULATION: Record<string, string> = {
  black: "#24272b", white: "#f3f1ea", grey: "#8b9299", gray: "#8b9299", red: "#cf2430", orange: "#ee7a1c", yellow: "#f2c715",
  green: "#23884a", blue: "#2458c5", violet: "#7c43b8", purple: "#7c43b8", brown: "#7c4a26", pink: "#ec8fb0", tan: "#cfae7d",
  transparent: "#dcd9cf",
};
/** Palabras que el navegador acepta donde va un color, pero que no son uno. */
const NOT_A_COLOR = new Set(["currentcolor", "inherit", "initial", "unset", "revert", "revert-layer"]);

const UNKNOWN_TONE = "#9aa3ad";

/**
 * Los tonos con que se dibuja un cable (el de base y el de la raya), en todas las
 * pantallas y hojas; ninguno si no tiene color cargado. El color es texto libre
 * ("violeta", "light blue"): lo que no es un color que se pueda dibujar va en gris.
 */
export function insulationTones(color: string | null): string[] {
  return wireColors(color).map((word) => {
    const name = word.toLowerCase();
    const hex = /^#?([0-9a-f]{6})$/.exec(name)?.[1];
    const drawable = hex ? `#${hex}` : !NOT_A_COLOR.has(name) && globalThis.CSS?.supports("color", name) ? name : null;
    return INSULATION[name] ?? drawable ?? UNKNOWN_TONE;
  });
}

/** El tono de base de un cable, y un gris si no tiene color. */
export const insulationColor = (color: string | null): string => insulationTones(color)[0] ?? UNKNOWN_TONE;

/** Fondo de la muestra de color: un color lleno, o los dos en diagonal. */
export function swatchBackground(color: string | null): string {
  const [base, stripe] = insulationTones(color);
  return stripe ? `linear-gradient(135deg, ${base} 50%, ${stripe} 50%)` : base || "transparent";
}

/**
 * El color en palabras, para que se lea en una hoja impresa en blanco y negro:
 * el texto tal cual (así se carga normalmente: "violet", "red/white"), y si es
 * un código hexadecimal, el nombre del color más parecido.
 */
export function colorWord(color: string | null): string {
  const c = color?.trim();
  if (!c) return "—";
  const hex = /^#?([0-9a-f]{6})$/i.exec(c)?.[1];
  if (!hex) return c;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return COLOR_NAMES.reduce((best, named) =>
    (named[1] - r) ** 2 + (named[2] - g) ** 2 + (named[3] - b) ** 2 < (best[1] - r) ** 2 + (best[2] - g) ** 2 + (best[3] - b) ** 2 ? named : best,
  )[0];
}

const COLOR_NAMES: [string, number, number, number][] = [
  ["black", 0, 0, 0], ["white", 255, 255, 255], ["grey", 128, 128, 128], ["red", 220, 0, 0], ["orange", 255, 140, 0],
  ["yellow", 255, 220, 0], ["green", 0, 150, 0], ["blue", 0, 60, 220], ["violet", 130, 0, 220], ["brown", 130, 70, 20],
  ["pink", 255, 150, 190],
];

/** Medidas nominales de termocontraíble (pulgadas, diámetro suministrado). */
const HEAT_SHRINK_INCHES: [number, string][] = [
  [1 / 16, "1/16"], [3 / 32, "3/32"], [1 / 8, "1/8"], [3 / 16, "3/16"], [1 / 4, "1/4"], [3 / 8, "3/8"],
  [1 / 2, "1/2"], [3 / 4, "3/4"], [1, "1"], [1.5, "1-1/2"], [2, "2"],
];

/** "3/16\"" si el diámetro suministrado es una medida nominal en pulgadas; si no, en mm. */
export function heatShrinkSize(suppliedMm: number): string {
  const nominal = HEAT_SHRINK_INCHES.find(([inches]) => Math.abs(inches * 25.4 - suppliedMm) < 0.25);
  return nominal ? `${nominal[1]}"` : `${suppliedMm.toFixed(1)} mm`;
}

/**
 * Termocontraíble del tramo que llega a un conector (lista de corte, título de
 * cada bloque): el asignado al segmento o, si no tiene, el más chico de la
 * biblioteca que sirve para su diámetro (sugerido por `calc_results`). Sin
 * ninguno que sirva, el diámetro del mazo para saber qué comprar.
 */
export function connectorHeatShrink(project: ProjectData, library: Library, connectorId: number, diameters: SegmentDiameterInfo[]): string[] {
  const connector = project.connector_instances.find((c) => c.id === connectorId);
  if (!connector) return [];
  const notes = project.segments
    .filter((seg) => seg.node_a_id === connector.node_id || seg.node_b_id === connector.node_id)
    .map((seg) => segmentHeatShrink(project, library, seg.id, diameters));
  return [...new Set(notes.filter((n): n is string => n !== null))];
}

/** Termo de un tramo: el asignado, o el sugerido por el cálculo; sin ninguno que sirva, el diámetro del mazo. */
export function segmentHeatShrink(project: ProjectData, library: Library, segmentId: number, diameters: SegmentDiameterInfo[]): string | null {
  const seg = project.segments.find((s) => s.id === segmentId);
  const assigned = library.covering_defs.find((c) => c.part_id === seg?.covering_library_part_id)?.supplied_diameter_mm;
  if (assigned !== undefined) return heatShrinkSize(assigned);
  const info = diameters.find((d) => d.segment_id === segmentId);
  const suggested = info?.covering_options.find((o) => o.fits);
  if (suggested) return `${heatShrinkSize(suggested.supplied_diameter_mm)} (suggested)`;
  return info ? `none in library fits · bundle Ø ${info.final_diameter_mm.toFixed(1)} mm` : null;
}

/** Una salida de un breakout en la hoja de armado: un conector (o masa) o el tramo a otro breakout. */
export interface AssemblyOutlet {
  nodeId: number;
  /** El nombre del conector o la masa (logic/names.ts); vacío si es otro breakout. */
  name: string;
  /** Número de parte del conector o terminal. */
  part: string;
  /** Con qué enchufa, si es de interconexión (`matesWith`). */
  matesWith: string | null;
  lengthMm: number;
  hs: string | null;
  /** Número del breakout al que lleva, si no termina en un conector. */
  branch: number | null;
  /**
   * Sale hacia atrás (hacia el conector principal, al lado del tramo que llega):
   * como está en el diagrama (del mismo lado que el tramo que llega); sin
   * posiciones en el diagrama, la marca del tramo (`leaves_backward`).
   */
  backward: boolean;
  /** Si sale hacia atrás: arriba (true) o abajo (false) del tramo que llega, como en el diagrama; null sin posiciones. */
  above: boolean | null;
}

export interface AssemblyBranch {
  /** 0 = el conector principal; 1, 2… los breakouts. */
  num: number;
  nodeId: number;
  parentNum: number | null;
  inLengthMm: number;
  inHs: string | null;
  outlets: AssemblyOutlet[];
}

/**
 * Esqueleto del arnés para la hoja de armado, como la hoja a mano del taller:
 * el conector principal (0) y los breakouts numerados, cada uno con sus salidas
 * (largo, conector y termo de cada tramo). Se numera recorriendo desde el
 * principal; en cada breakout, la rama más grande se numera última, así el
 * tronco queda 1, 2, 3… y las ramas laterales después. Las salidas van en el
 * orden del diagrama (de arriba abajo).
 */
export function assemblyBranches(project: ProjectData, library: Library, diameters: SegmentDiameterInfo[]): AssemblyBranch[] {
  const main = project.connector_instances.find((c) => c.id === project.project.main_connector_instance_id);
  const root = main?.node_id ?? project.connector_instances[0]?.node_id ?? project.nodes[0]?.id;
  if (root === undefined) return [];
  const links = (n: number) => project.segments.filter((s) => s.node_a_id === n || s.node_b_id === n).map((s) => ({ seg: s, to: s.node_a_id === n ? s.node_b_id : s.node_a_id }));
  const size = (n: number, from: number): number => 1 + links(n).filter((l) => l.to !== from).reduce((t, l) => t + size(l.to, n), 0);
  const y = (n: number) => project.nodes.find((x) => x.id === n)?.diagram_y ?? 0;
  const at = (n: number | null) => {
    const p = project.nodes.find((x) => x.id === n);
    return p?.diagram_x != null && p.diagram_y != null ? { x: p.diagram_x, y: p.diagram_y } : null;
  };
  const branches: AssemblyBranch[] = [];
  const visit = (node: number, from: number | null, parentNum: number | null, inSeg: { length_mm: number; id: number } | null) => {
    const branch: AssemblyBranch = {
      num: branches.length,
      nodeId: node,
      parentNum,
      inLengthMm: inSeg?.length_mm ?? 0,
      inHs: inSeg ? segmentHeatShrink(project, library, inSeg.id, diameters) : null,
      outlets: [],
    };
    branches.push(branch);
    const out = links(node).filter((l) => l.to !== from);
    const isLeaf = (l: { to: number }) => links(l.to).length <= 1;
    // Primero se numeran las ramas chicas; la más grande (el tronco) al final.
    const sub = out.filter((l) => !isLeaf(l)).sort((a, b) => size(a.to, node) - size(b.to, node));
    const nums = new Map<number, number>();
    for (const l of sub) {
      nums.set(l.to, branches.length);
      visit(l.to, node, branch.num, l.seg);
    }
    branch.outlets = out
      .sort((a, b) => y(a.to) - y(b.to))
      .map((l) => {
        const connectors = project.connector_instances.filter((c) => c.node_id === l.to);
        const ground = project.ground_points.find((g) => g.node_id === l.to);
        return {
          nodeId: l.to,
          name: connectors.map(connectorName).join(" / ") || (ground ? groundName(ground) : "") || (isLeaf(l) ? nodeName(project, l.to) : ""),
          part: connectors.map((c) => partNameAndNumber(library, c.library_part_id)).join(" / ") || (ground ? partNameAndNumber(library, ground.terminal_library_part_id) : ""),
          matesWith: connectors.map(matesWith).filter(Boolean).join(" / ") || null,
          lengthMm: l.seg.length_mm,
          hs: segmentHeatShrink(project, library, l.seg.id, diameters),
          branch: nums.get(l.to) ?? null,
          ...side(node, from, l.to, l.seg.leaves_backward),
        };
      });
  };
  // Del mismo lado que el tramo que llega (ángulo de menos de 90° con él, en el diagrama) = hacia atrás.
  const side = (node: number, from: number | null, to: number, flag: boolean) => {
    const [h, f, t] = [at(node), at(from), at(to)];
    if (!h || !f || !t) return { backward: flag, above: null };
    const [inX, inY, outX, outY] = [f.x - h.x, f.y - h.y, t.x - h.x, t.y - h.y];
    const backward = inX * outX + inY * outY > 0;
    // Arriba o abajo del tramo que llega, mirando el breakout con ese tramo a la izquierda.
    return { backward, above: backward ? inX * outY - inY * outX > 0 : null };
  };
  visit(root, null, null, null);
  return branches;
}

/**
 * Dónde va cada breakout en la vista general de la hoja de armado (columna y
 * fila de una grilla). El tronco (la rama numerada última) sigue en la fila de
 * su breakout; las laterales bajan a filas nuevas. Las laterales de lo que está
 * más adelante en el tronco toman las filas de más arriba: así la línea de una
 * lateral nunca cruza las de otro breakout (en el chasis TC2000 las de 7 bajaban
 * por encima de las de 1 y se cruzaban).
 */
export function overviewGrid(branches: AssemblyBranch[]): { grid: Map<number, { col: number; row: number }>; rows: number } {
  const grid = new Map<number, { col: number; row: number }>();
  let rows = 0;
  const place = (num: number, col: number, row: number) => {
    grid.set(num, { col, row });
    const kids = branches[num].outlets.filter((o) => o.branch !== null).map((o) => o.branch!).sort((a, b) => a - b);
    if (kids.length > 0) place(kids[kids.length - 1], col + 1, row);
    for (const k of kids.slice(0, -1)) place(k, col + 1, ++rows);
  };
  if (branches.length > 0) place(0, 0, 0);
  return { grid, rows };
}

/** Cables iguales de la lista de corte, en un renglón con la cantidad (ver `mergeCutRows`). */
export interface MergedCutRow {
  wireType: string;
  color: string;
  twist: string | null;
  cutMm: number;
  count: number;
  /** Los cables que junta (W001, WC1…), en el orden de la lista. */
  ids: string[];
}

/**
 * La lista de corte sin nombres (Martin: "si hay 5 cables 22 AWG del mismo
 * color y largo, que diga 22 AWG azul largo × 5"): junta los renglones del
 * mismo tipo, color, largo de corte y trenzado (un trenzado se corta con su
 * par, no suelto), en el orden en que aparece el primero de cada uno.
 */
export function mergeCutRows(rows: CutRow[]): MergedCutRow[] {
  const merged = new Map<string, MergedCutRow>();
  for (const r of rows) {
    const key = JSON.stringify([r.wireType, colorKey(r.color), r.cutMm, r.twist]);
    const m = merged.get(key) ?? { wireType: r.wireType, color: r.color, twist: r.twist, cutMm: r.cutMm, count: 0, ids: [] };
    m.count += 1;
    m.ids.push(r.id);
    merged.set(key, m);
  }
  return [...merged.values()];
}

/** Metros a cortar de cada tipo de cable (plan 8.1, totales por WireDef). */
export function wireTotals(rows: CutRow[]): WireTotal[] {
  const totals = new Map<string, WireTotal>();
  for (const row of rows) {
    const t = totals.get(row.wireType) ?? { wireType: row.wireType, count: 0, meters: 0 };
    t.count += 1;
    t.meters += row.cutMm / 1000;
    totals.set(row.wireType, t);
  }
  return [...totals.values()].sort((a, b) => natural(a.wireType, b.wireType));
}

const isCavity = (end: WireEnd, cavityId: number) => end.kind === "cavity" && end.cavity_assignment_id === cavityId;

/**
 * "Termina en" de un pin, escrito: sus destinos y por qué splices pasa. Qué
 * destinos son (nets que no siguen por las masas, solo el otro lado de un
 * splice) lo decide el núcleo (`pin_destinations` en topology.rs); acá solo se
 * nombran.
 */
export function terminatesAt(project: ProjectData, library: Library, destination: PinDestinations | undefined): string {
  if (!destination) return "—";
  const label = (end: WireEnd) =>
    end.kind === "cavity"
      ? cavityLabel(project, library, end.cavity_assignment_id)
      : end.kind === "ground"
        ? groundLabel(project, end.ground_point_id)
        : sheetEndLabel(project, end);
  const unique = (labels: string[]) => [...new Set(labels.filter((l) => l !== "—"))];
  const ends = unique(destination.ends.map(label));
  const via = unique(destination.via_splices.map((id) => spliceLabel(project, id)));
  if (ends.length === 0 && via.length === 0) return "—";
  return `${ends.join(", ") || "—"}${via.length ? ` (via ${via.join(", ")})` : ""}`;
}

/** "SP: Coils pin 2": el splice por su nombre. */
function spliceLabel(project: ProjectData, spliceId: number | null): string {
  const s = project.splice_instances.find((x) => x.id === spliceId);
  return s ? spliceName(s) : "—";
}

/** "Chassis": la masa por su nombre. */
function groundLabel(project: ProjectData, groundId: number | null): string {
  const g = project.ground_points.find((x) => x.id === groundId);
  return g ? groundName(g) : "—";
}

/**
 * "PDM30:28": el conector por su nombre y la vía; si es el conector de un
 * dispositivo, primero el nombre del pin, como en las planillas del taller:
 * "PDM30 · OUT11 (A6)".
 */
function cavityLabel(project: ProjectData, library: Library, cavityId: number | null): string {
  const connector = project.connector_instances.find((c) => c.cavities.some((cav) => cav.id === cavityId));
  const cav = connector?.cavities.find((c) => c.id === cavityId);
  if (!connector || !cav) return "—";
  const devicePin = devicePinName(library, connector.device_connector_id, cav.cavity_id);
  if (devicePin) return `${connectorName(connector)} · ${devicePin} (${cav.cavity_id})`;
  return pinName(connector, cav.cavity_id);
}

/** Alto de la vista en un tramo de pinout de `rows` renglones (mm): el del bloque, entre 12 y 40. */
export const pinoutViewMm = (rows: number) => Math.min(40, Math.max(12, Math.max(rows, 1) * 4.2));

/** Un tramo de la hoja de pinout: renglones de un conector que van juntos en una hoja. */
export interface PinoutChunk<T> {
  /** Índice del conector en la lista recibida. */
  block: number;
  rows: T[];
  /** Sigue a un tramo anterior del mismo conector ("X1 (cont.)"). */
  cont: boolean;
  /** Empieza hoja nueva (los demás van a continuación del anterior, separados por un espacio). */
  newPage: boolean;
}

/** Un conector para paginar, con sus altos medidos en pantalla (mm). */
export interface PinoutBlock<T> {
  rows: T[];
  /** Alto de cada renglón. */
  rowMm: number[];
  /** Alto mínimo del conector entero: su nombre, su pieza y su dibujo con las notas. */
  minMm: number;
  /** Alto de las notas debajo del dibujo, para un tramo (que lleva el dibujo a su medida). */
  notesMm: number;
  /** Grupo (grandes, chicos): solo se adelanta un conector del mismo grupo que el que espera. */
  group?: number;
}

/**
 * Pagina la hoja de pinout. Cada conector va entero: si no entra en lo que
 * queda de la hoja, se adelanta el próximo que sí entre y él va primero en la
 * hoja siguiente (Martin, 2026-12-15: quedaba mucho papel en blanco), siempre
 * dentro de su grupo: los grandes no se mezclan con los chicos (2026-12-17). Solo se
 * parte el que no entra en una hoja entera (el de motor, una ECU): ocupa lo que
 * queda si ahí entran al menos `minRows` renglones, y cada continuación
 * empieza hoja nueva y repite nombre, conector y vista. Un tramo no es más bajo
 * que su vista.
 */
export function paginatePinout<T>(blocks: PinoutBlock<T>[], o: { pageMm: number; titleMm: number; gapMm: number; minRows?: number }): PinoutChunk<T>[] {
  const minRows = o.minRows ?? 8;
  /** Alto de los renglones `from` a `to` (sin incluirlo) de un conector. */
  const height = (b: PinoutBlock<T>, from: number, to: number) =>
    Math.max(
      b.rowMm.slice(from, to).reduce((t, mm) => t + mm, 0),
      from === 0 && to === b.rows.length ? b.minMm : pinoutViewMm(to - from) + 2 + b.notesMm,
    );
  const out: PinoutChunk<T>[] = [];
  const queue = blocks.map((_, i) => i);
  let used = o.titleMm;
  let pageEmpty = true;
  let start = 0; // primer renglón sin ubicar del conector que va primero en la cola
  const nextPage = () => {
    used = 0;
    pageEmpty = true;
  };
  const place = (block: number, from: number, to: number) => {
    out.push({ block, rows: blocks[block].rows.slice(from, to), cont: from > 0, newPage: pageEmpty && out.length > 0 });
    used += (pageEmpty ? 0 : o.gapMm) + height(blocks[block], from, to);
    pageEmpty = false;
  };
  while (queue.length > 0) {
    const room = o.pageMm - used - (pageEmpty ? 0 : o.gapMm);
    const first = blocks[queue[0]];
    const total = first.rows.length;
    if (height(first, start, total) <= room) {
      place(queue.shift()!, start, total);
      start = 0;
      continue;
    }
    let n = 0;
    while (start + n < total && height(first, start, start + n + 1) <= room) n++;
    const longerThanPage = height(first, 0, total) > o.pageMm;
    const split = longerThanPage && (pageEmpty || n >= minRows);
    const other = split ? -1 : queue.findIndex((i, k) => k > 0 && blocks[i].group === first.group && height(blocks[i], 0, blocks[i].rows.length) <= room);
    if (other > 0) {
      const [i] = queue.splice(other, 1);
      place(i, 0, blocks[i].rows.length);
    } else if (split || pageEmpty) {
      // Con la hoja vacía y nada para adelantar también se parte: es la primera, que lleva el
      // título, y si no quedaría en blanco.
      const to = Math.min(start + Math.max(n, 1), total);
      place(queue[0], start, to);
      start = to;
      if (start >= total) {
        queue.shift();
        start = 0;
      }
      nextPage();
    } else nextPage();
  }
  return out;
}

/**
 * Hoja de pinout de un conector, con el formato de las hojas del taller:
 * un renglón por vía — Pin · Función · Termina en. Si una vía tiene varios
 * cables, sus funciones van juntas; sin cable, "n/c" y su referencia externa
 * (qué hay del otro lado) si la tiene.
 */
export function pinoutRows(project: ProjectData, library: Library, connectorId: number, destinationOf: (cavityId: number) => PinDestinations | undefined): PinRow[] {
  const connector = project.connector_instances.find((c) => c.id === connectorId);
  if (!connector) return [];
  return connector.cavities.map((cav) => {
    // En el conector de un dispositivo, la función es el nombre del pin (OUT11), como en la planilla del PDM.
    const pinName = devicePinName(library, connector.device_connector_id, cav.cavity_id);
    const wires = project.wire_instances.filter((w) => isCavity(w.end_a, cav.id) || isCavity(w.end_b, cav.id));
    if (wires.length === 0) return { pin: cav.cavity_id, fn: pinName ?? "n/c", goesTo: cav.external_reference ?? "" };
    const goesTo = terminatesAt(project, library, destinationOf(cav.id));
    return {
      pin: cav.cavity_id,
      fn: pinName ?? [...new Set(wires.map((w) => wireFunction(library, w)))].join(" / "),
      goesTo: goesTo === "—" ? (cav.external_reference ?? "—") : goesTo,
    };
  });
}

/**
 * Lista de etiquetas (plan 7.4): el arnés (nombre + código, va en el conector
 * principal), cada conector (su nombre descriptivo) y los cables con etiqueta.
 */
export interface LabelRow {
  kind: string;
  /** El ID de lo que lleva la etiqueta (el conector principal, para la del arnés). */
  id: string;
  /** Dónde va, para la hoja impresa: el conector principal, nada (un conector lleva su nombre), o el cable. */
  on: string;
  text: string;
}

export function labelRows(project: ProjectData): LabelRow[] {
  const p = project.project;
  const main = project.connector_instances.find((c) => c.id === p.main_connector_instance_id);
  return [
    { kind: "Harness", id: main?.short_id ?? "", on: main ? connectorName(main) : "", text: [p.name, p.harness_code].filter(Boolean).join(" · ") },
    ...project.connector_instances.map((c) => ({ kind: "Connector", id: c.short_id, on: "", text: c.name })),
    ...project.wire_instances.filter((w) => w.label).map((w) => ({ kind: "Wire", id: w.short_id, on: w.short_id, text: w.label! })),
  ];
}

/**
 * Las etiquetas para el programa de la impresora: las mismas columnas de
 * siempre (tipo, ID, texto), para que su plantilla las siga encontrando. La hoja
 * impresa, en cambio, no lleva IDs de conector (Martin, 2026-11-26).
 */
export function labelCsvRows(project: ProjectData): string[][] {
  return labelRows(project).map((r) => [r.kind, r.id, r.text]);
}

/** CSV con encabezado; comillas solo donde hacen falta. */
export function toCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
