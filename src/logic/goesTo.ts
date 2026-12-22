/**
 * A dónde va un cable, escrito ("Goes to" en el pinout, From / To en Wires y en
 * el Inspector): los destinos que hay, qué es cada uno, cómo se buscan y cómo se
 * interpreta lo escrito. Funciones puras, chequeadas en tests/goesTo.test.ts.
 */
import type { ProjectData, WireEnd, WireInstance } from "../model/project";
import { devicePin, type Library } from "../model/library.ts";
import { componentName, connectorName, groundName, hasName, pinName, spliceName } from "./names.ts";
import { BLANK_END, cavityEnd, endLabel, isBlankEnd, looseLabel, otherEnd } from "./projectEdit.ts";

export interface EndChoice {
  label: string;
  end: WireEnd;
  /** Otra forma de escribir el mismo destino: se encuentra y se acepta, pero no se ofrece. */
  hidden?: boolean;
  /** El ID de lo que nombra (X14, SP3): solo para distinguir dos con el mismo nombre. */
  id?: string;
  /**
   * Qué es, para no ir a mirarlo a su conector (Martin, 2026-12-22): el nombre de
   * la vía en el dispositivo, la función de lo que tiene conectado y a dónde va,
   * o que está libre; o cuántos cables llegan a un splice o una masa.
   */
  detail?: string;
  /** La función del cable que espera ahí sin destino; se junta con el que se conecte (`connectFromPin`). */
  waiting?: string;
}

/** Los cables de cada vía. Recorrerlos todos por cada vía de un arnés grande se notaba al escribir. */
function wiresByCavity(project: ProjectData): Map<number, WireInstance[]> {
  const out = new Map<number, WireInstance[]>();
  for (const w of project.wire_instances)
    for (const id of new Set([w.end_a, w.end_b].map((e) => (e.kind === "cavity" ? e.cavity_assignment_id : null))))
      if (id !== null) out.set(id, [...(out.get(id) ?? []), w]);
  return out;
}

const distinct = (texts: (string | null | undefined)[]) => [...new Set(texts.map((t) => t?.trim()).filter((t): t is string => !!t))];

/**
 * Lo que se puede escribir en "Goes to". La lista ofrece los destinos por su
 * nombre ("Motor:EE", "SP: 12V+ INJ", "GND"; logic/names.ts); por el ID ("X1:EE",
 * "SP3", "G1") o el nombre de la vía en su dispositivo ("PDM30 OUT11") se
 * encuentran y se aceptan igual, pero no se repiten en la lista (`hidden`).
 */
export function endChoices(project: ProjectData, library: Library): EndChoice[] {
  const out: EndChoice[] = [];
  const wiresAt = wiresByCavity(project);
  const pinNames = new Map(project.connector_instances.flatMap((c) => c.cavities.map((cav) => [cav.id, pinName(c, cav.cavity_id)])));
  /** A dónde va el cable de una vía: dos señales con el mismo nombre se distinguen por eso. */
  const goesTo = (end: WireEnd) => (end.kind === "cavity" ? pinNames.get(end.cavity_assignment_id ?? -1) : endLabel(project, end));
  for (const c of project.connector_instances) {
    const pins = c.cavities.map((cav) => devicePin(library, c.device_connector_id, cav.cavity_id));
    const named = hasName(c);
    c.cavities.forEach((cav, i) => {
      const end = cavityEnd(cav.id);
      const wires = wiresAt.get(cav.id) ?? [];
      const waiting = wires.find((w) => isBlankEnd(otherEnd(w, cav.id)));
      const pin = pins[i];
      const functions = distinct(wires.map((w) => w.specific_name));
      const what = distinct([pin?.name, ...(functions.length > 0 ? functions : [pin?.function, cav.external_reference])]);
      const taken = distinct(wires.map((w) => goesTo(otherEnd(w, cav.id))));
      const state = wires.length === 0 ? "free" : waiting ? "no destination yet" : taken.length > 0 ? `→ ${taken.join(", ")}` : null;
      out.push({
        label: pinName(c, cav.cavity_id),
        end,
        id: c.short_id,
        detail: [what.join(" · "), state].filter(Boolean).join(taken.length > 0 && !waiting ? " " : " · ") || undefined,
        waiting: waiting ? (waiting.specific_name?.trim() ?? "") : undefined,
      });
      if (named) out.push({ label: `${c.short_id}:${cav.cavity_id}`, end, hidden: true });
      // Un nombre en dos vías (pines en paralelo) lleva la vía: "PDM30 OUT1 (A10)".
      const repeated = pins.filter((p) => p?.name === pin?.name).length > 1;
      if (pin?.name) out.push({ label: `${connectorName(c)} ${pin.name}${repeated ? ` (${cav.cavity_id})` : ""}`, end, hidden: true });
    });
  }
  const arriving = (kind: "splice_id" | "ground_point_id" | "component_instance_id", id: number) => {
    const count = project.wire_instances.filter((w) => w.end_a[kind] === id || w.end_b[kind] === id).length;
    return count === 0 ? "no wires yet" : `${count} wire${count === 1 ? "" : "s"}`;
  };
  for (const s of project.splice_instances) {
    const end: WireEnd = { ...BLANK_END, kind: "splice", splice_id: s.id };
    out.push({ label: spliceName(s), end, id: s.short_id, detail: arriving("splice_id", s.id) });
    if (hasName(s)) out.push({ label: s.short_id, end, hidden: true }, { label: s.name.trim(), end, hidden: true });
  }
  for (const g of project.ground_points) {
    const end: WireEnd = { ...BLANK_END, kind: "ground", ground_point_id: g.id };
    out.push({ label: groundName(g), end, id: g.short_id, detail: arriving("ground_point_id", g.id) });
    if (hasName(g)) out.push({ label: g.short_id, end, hidden: true });
  }
  for (const k of project.component_instances) {
    const end: WireEnd = { ...BLANK_END, kind: "component", component_instance_id: k.id };
    out.push({ label: componentName(k), end, id: k.short_id, detail: arriving("component_instance_id", k.id) });
    if (hasName(k)) out.push({ label: k.short_id, end, hidden: true });
  }
  // Suelto en un nodo (el cable llega hasta ahí y no se conecta): se busca escribiendo "loose".
  for (const n of project.nodes) out.push({ label: looseLabel(project, n), end: { ...BLANK_END, kind: "loose", node_id: n.id } });
  // Dos con el mismo nombre (Checks lo avisa): en la lista llevan su ID, "Coil:1 (X14)",
  // para poder elegir el que es; si no, los dos iban al primero. Solo entre cosas
  // distintas: las vías "a6" y "A6" de un mismo conector no se confunden.
  const ids = new Map<string, Set<string>>();
  for (const c of out) if (!c.hidden && c.id) ids.set(c.label.toLowerCase(), (ids.get(c.label.toLowerCase()) ?? new Set()).add(c.id));
  return out.map((c) => (!c.hidden && c.id && (ids.get(c.label.toLowerCase())?.size ?? 0) > 1 ? { ...c, label: `${c.label} (${c.id})` } : c));
}

/**
 * Lo que dice la vía de destino y no se ve en "Goes to": su nombre y función en
 * el dispositivo ("OUT11 · 8 A Output 11") o su referencia externa; null si no
 * dice nada (la función del cable es la misma en las dos puntas).
 */
export function pinFacts(project: ProjectData, library: Library, end: WireEnd): string | null {
  if (end.kind !== "cavity" || end.cavity_assignment_id === null) return null;
  for (const c of project.connector_instances) {
    const cav = c.cavities.find((x) => x.id === end.cavity_assignment_id);
    if (!cav) continue;
    const pin = devicePin(library, c.device_connector_id, cav.cavity_id);
    return distinct([pin?.name, pin?.function, cav.external_reference]).join(" · ") || null;
  }
  return null;
}

const keyOf = (e: WireEnd) => `${e.kind}:${e.cavity_assignment_id ?? e.splice_id ?? e.ground_point_id ?? e.component_instance_id ?? e.node_id}`;

/**
 * Si `text` es esa forma de escribir el destino, completa. El conector, splice o
 * nombre de pin no distinguen mayúsculas; la vía sí ("N" y "n" son pines distintos
 * en un Amphenol).
 */
function isWhole({ label, end }: EndChoice, text: string): boolean {
  const [head, ...rest] = text.split(":");
  // Solo la vía de un conector distingue mayúsculas: "SP: 12V+ INJ" también lleva ":".
  if (end.kind !== "cavity" || !label.includes(":") || rest.length === 0) return label.toLowerCase() === text.toLowerCase();
  const [name, ...pin] = label.split(":");
  return name.toLowerCase() === head.toLowerCase() && pin.join(":") === rest.join(":");
}

/** Más que esto no se recorre con la vista; un conector militar grande (128 vías) entra entero. */
const LIMIT = 200;

/**
 * La lista de "Goes to" para un texto: los destinos que lo contienen en
 * cualquier parte, sin importar mayúsculas, en su nombre o en otra forma de
 * escribirlo ("X3:r" o "motor:r" encuentran "MOTOR:r"); después, los que lo
 * tienen en lo que son ("damper": la vía del cable Damper FL). El primero es el que
 * elige Enter: si lo escrito es un destino completo, es ese y no otro que lo
 * contiene ("SP: 12V+" no es "SP: 12V+ INJ"). Después, los que coinciden también en
 * mayúsculas (la vía "r" no es la "R").
 */
export function searchEnds(choices: EndChoice[], text: string): EndChoice[] {
  const query = text.trim();
  if (!query) return [];
  const words = query.toLowerCase().split(/\s+/);
  const hidden = new Map<string, EndChoice[]>();
  for (const c of choices) if (c.hidden) hidden.set(keyOf(c.end), [...(hidden.get(keyOf(c.end)) ?? []), c]);
  const ranked: EndChoice[][] = [[], [], [], [], [], []];
  for (const c of choices) {
    if (c.hidden) continue;
    const others = hidden.get(keyOf(c.end)) ?? [];
    const texts = [c.label, ...others.map((o) => o.label)];
    // Dejarlo suelto en un nodo es raro: al final, aunque el nodo se llame como lo que se busca.
    if (c.end.kind === "loose") {
      if (c.label.toLowerCase().includes(query.toLowerCase())) ranked[5].push(c);
      continue;
    }
    // Lo que se ve en la lista gana sobre las otras formas de escribirlo, igual que en `parseEnd`.
    if (isWhole(c, query)) ranked[0].push(c);
    else if (others.some((o) => isWhole(o, query))) ranked[1].push(c);
    else if (texts.some((t) => t.includes(query))) ranked[2].push(c);
    else if (texts.some((t) => t.toLowerCase().includes(query.toLowerCase()))) ranked[3].push(c);
    else if (words.every((w) => c.detail?.toLowerCase().includes(w))) ranked[4].push(c);
  }
  return ranked.flat().slice(0, LIMIT);
}

/** Un renglón de la lista con el campo vacío: un destino, o un conector del que después se elige la vía. */
export interface BrowseItem {
  label: string;
  detail?: string;
  group: string;
  /** Elegirlo no confirma: escribe "Motor:" y muestra sus vías. */
  opens?: boolean;
}

/**
 * Lo que se ofrece antes de escribir nada: si el cable sale de una vía (`other`,
 * su otra punta), las que esperan un destino con la misma función, que casi siempre
 * es esa y se juntan en un solo cable (`connectFromPin`); después, los conectores
 * (menos el suyo), splices, masas y componentes, para no tener que acordarse de
 * cómo se llaman.
 */
export function browseEnds(project: ProjectData, choices: EndChoice[], fn: string | null | undefined, other: WireEnd | null): BrowseItem[] {
  const pin = other?.kind === "cavity" ? other.cavity_assignment_id : null;
  const except = pin === null ? undefined : project.connector_instances.find((c) => c.cavities.some((cav) => cav.id === pin));
  const own = new Set(except?.cavities.map((cav) => cav.id));
  const wanted = pin === null ? undefined : fn?.trim().toLowerCase();
  const wires = wiresByCavity(project);
  const visible = choices.filter((c) => !c.hidden);
  return [
    ...visible
      .filter((c) => wanted && c.waiting?.toLowerCase() === wanted && !own.has(c.end.cavity_assignment_id!))
      .map((c) => ({ label: c.label, detail: c.detail, group: "Same function, waiting for a destination" })),
    ...project.connector_instances
      .filter((c) => c.id !== except?.id && c.cavities.length > 0)
      .map((c) => ({
        label: `${connectorName(c)}:`,
        detail: `${c.cavities.length} pins, ${c.cavities.filter((cav) => !wires.has(cav.id)).length} free`,
        group: "Connectors",
        opens: true,
      }))
      .filter((item, i, all) => all.findIndex((other) => other.label.toLowerCase() === item.label.toLowerCase()) === i),
    ...visible.filter((c) => c.end.kind === "splice" || c.end.kind === "ground" || c.end.kind === "component").map((c) => ({ label: c.label, detail: c.detail, group: "Splices, grounds and components" })),
  ];
}

/**
 * El extremo que corresponde a un texto de "Goes to", o null si no existe (o si
 * es un nombre repetido sin su ID). Lo que se ve en la lista gana sobre las otras
 * formas de escribirlo (un splice "GND" no le gana a la masa "GND").
 */
export function parseEnd(project: ProjectData, library: Library, text: string): WireEnd | null {
  const t = text.trim();
  if (!t) return null;
  const all = endChoices(project, library);
  for (const hidden of [false, true])
    for (const matches of [(c: EndChoice) => c.label === t, (c: EndChoice) => isWhole(c, t)]) {
      const found = all.filter((c) => !!c.hidden === hidden && matches(c));
      // Dos equipos con el mismo nombre tienen los dos su "PDM30 OUT11": no se sabe cuál.
      if (found.length > 0) return new Set(found.map((c) => keyOf(c.end))).size === 1 ? found[0].end : null;
    }
  return null;
}
