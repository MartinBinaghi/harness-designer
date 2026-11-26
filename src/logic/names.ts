import type { ComponentInstance, ConnectorInstance, GroundPoint, ProjectData, SpliceInstance, WireEnd } from "../model/project";

/*
 * Cómo se nombra un conector, splice, masa o componente donde hay que
 * reconocerlo: en la pantalla, en las hojas y en los mensajes. Por su nombre; el
 * ID (X1, SP3, G1) es un código interno que va en su propia columna y se puede
 * buscar, pero no se muestra para identificar (Martin, 2026-11-26: "X14" no dice
 * nada mientras se carga, y obligaba a ir y venir entre paneles). Sin nombre, el
 * ID. Un splice lleva "SP: " adelante, para que se sepa que es un splice. Es la
 * misma regla que `label()` en el núcleo (model/project/mod.rs).
 */

/** El nombre sin espacios de más; "" si no tiene (también si falta, en datos a medio armar). */
const nameOf = (x: { name?: string | null }) => (x.name ?? "").trim();

export function connectorName(c: ConnectorInstance): string {
  return nameOf(c) || c.short_id;
}

/** Una vía: "Motor:EE". */
export function pinName(c: ConnectorInstance, cavityId: string): string {
  return `${connectorName(c)}:${cavityId}`;
}

/** "SP: 12V+ INJ", o "SP3" si no tiene nombre. */
export function spliceName(s: SpliceInstance): string {
  const name = nameOf(s);
  return name ? `SP: ${name}` : s.short_id;
}

export function groundName(g: GroundPoint): string {
  return nameOf(g) || g.short_id;
}

/** Si tiene nombre: entonces el ID se muestra aparte, como dato secundario. */
export function hasName(x: { name?: string | null }): boolean {
  return nameOf(x) !== "";
}

export function componentName(k: ComponentInstance): string {
  return nameOf(k) || k.short_id;
}

/** El ID de lo que hay en una punta de cable ("X1:EE", "SP3", "G1"), para buscar por él. */
export function endId(project: ProjectData, end: WireEnd): string {
  switch (end.kind) {
    case "cavity": {
      for (const c of project.connector_instances) {
        const cav = c.cavities.find((x) => x.id === end.cavity_assignment_id);
        if (cav) return `${c.short_id}:${cav.cavity_id}`;
      }
      return "";
    }
    case "splice":
      return project.splice_instances.find((s) => s.id === end.splice_id)?.short_id ?? "";
    case "ground":
      return project.ground_points.find((g) => g.id === end.ground_point_id)?.short_id ?? "";
    case "component":
      return project.component_instances.find((k) => k.id === end.component_instance_id)?.short_id ?? "";
    default:
      return "";
  }
}
