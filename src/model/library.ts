// Espejo de los structs serde en src-tauri/src/model/library.rs.
import type { CarPlan } from "./plan";

export type PartCategory =
  | "connector"
  | "device"
  | "contact"
  | "seal_plug"
  | "wire"
  | "splice"
  | "component"
  | "covering"
  | "accessory";

export interface Part {
  id: number;
  /** Número de parte del fabricante, para comprarla (puede quedar vacío). */
  part_number: string;
  /** Con lo que se la busca y se la elige; sin nombre, se usa el número. */
  name: string | null;
  manufacturer: string | null;
  description: string | null;
  category: PartCategory;
  purchase_unit: "unit" | "meter";
  qty_per_pack: number;
  price_usd: number | null;
  price_date: string | null;
}

export interface ConnectorDefCavity {
  cavity_id: string;
  contact_size: string;
}

export interface ConnectorDef {
  part_id: number;
  gender: "male" | "female";
  series: string | null;
  shell_size: string | null;
  counterpart_id: number | null;
  /** Parte trasera, por donde pasa el termo con adhesivo: redonda (Ø) o rectangular (ancho × alto). */
  back_shape: "round" | "rectangular" | null;
  back_diameter_mm: number | null;
  back_width_mm: number | null;
  back_height_mm: number | null;
  suggested_termination: "boot" | "adhesive_heatshrink" | "none" | null;
  /** Contacto de las vías con cable y tapón de las vías sin usar: uno por conector. */
  contact_part_id: number | null;
  seal_plug_part_id: number | null;
  /** Largo de la pieza de termo con adhesivo detrás del conector (varía según el conector). */
  adhesive_heatshrink_length_mm: number | null;
  /** Sin contactos aparte: el cable va directo a la pieza (bornes a tornillo, ojal), sin contacto ni tapón. */
  without_contacts: boolean;
  cavities: ConnectorDefCavity[];
}

export interface DeviceDefPin {
  id: number;
  cavity_id: string;
  name: string;
  function: string | null;
}

export interface DeviceDefConnector {
  id: number;
  label: string;
  connector_def_id: number;
  pins: DeviceDefPin[];
}

/** Un nombre repetido en dos vías de un conector (OUT1 en A1 y A10) es una misma salida en dos pines. */
export interface DeviceDef {
  part_id: number;
  connectors: DeviceDefConnector[];
}

export interface ContactDef {
  part_id: number;
  gender: "male" | "female";
  contact_size: string;
  gauge_min: string | null;
  gauge_max: string | null;
  /** Corriente máxima continua (A), del fabricante. */
  max_current_a: number | null;
}

export interface SealPlugDef {
  part_id: number;
  contact_size: string;
}

export interface WireDefConductor {
  id: number;
  label: string | null;
  gauge: string | null;
  color: string | null;
  is_shield: boolean;
}

export interface WireDef {
  part_id: number;
  gauge: string;
  spec: string | null;
  color: string | null;
  outer_diameter_mm: number;
  default_cut_margin_pct: number | null;
  /** Por conductor: corriente de un cable solo al aire, 40 °C de ambiente y 60 °C de aumento (A, como la da Raychem). */
  free_air_current_a: number | null;
  /** Temperatura máxima del cable (°C). */
  max_temperature_c: number | null;
  /** Por conductor: resistencia a 20 °C (mΩ por metro). */
  resistance_mohm_per_m: number | null;
  conductors: WireDefConductor[];
}

export interface SpliceDef {
  part_id: number;
  gauge_min: string | null;
  gauge_max: string | null;
  max_wires: number;
}

export interface ComponentDef {
  part_id: number;
  component_type: string;
  value: string | null;
  package: string | null;
}

export interface CoveringDef {
  part_id: number;
  supplied_diameter_mm: number;
  shrunk_diameter_mm: number;
  shrunk_wall_thickness_mm: number;
  has_adhesive: boolean;
}

export interface AccessoryDefConnectorMatch {
  series: string;
  shell_size: string;
}

export interface AccessoryDef {
  part_id: number;
  orientation: "straight" | "right_angle";
  cable_side_min_diameter_mm: number;
  cable_side_max_diameter_mm: number;
  leg_length_mm: number;
  overlap_mm: number;
  compatible_connectors: AccessoryDefConnectorMatch[];
}

export interface TMoldLeg {
  min_diameter_mm: number;
  max_diameter_mm: number;
  leg_length_mm: number;
}

export interface TMoldDef {
  part_id: number;
  overlap_mm: number;
  legs: TMoldLeg[];
}

export interface SignalType {
  id: number;
  name: string;
  default_color: string;
}

export interface Library {
  parts: Part[];
  connector_defs: ConnectorDef[];
  device_defs: DeviceDef[];
  contact_defs: ContactDef[];
  seal_plug_defs: SealPlugDef[];
  wire_defs: WireDef[];
  splice_defs: SpliceDef[];
  component_defs: ComponentDef[];
  covering_defs: CoveringDef[];
  accessory_defs: AccessoryDef[];
  t_mold_defs: TMoldDef[];
  signal_types: SignalType[];
  /** Planos de autos, para poner un arnés encima (Diagram, "On the car"). */
  car_plans: CarPlan[];
  /** Números de parte de la biblioteca base que ya recibió (los maneja el núcleo; ver base_library/merge.rs). */
  base_parts_received: string[];
}

export function emptyLibrary(): Library {
  return {
    parts: [],
    connector_defs: [],
    device_defs: [],
    contact_defs: [],
    seal_plug_defs: [],
    wire_defs: [],
    splice_defs: [],
    component_defs: [],
    covering_defs: [],
    accessory_defs: [],
    t_mold_defs: [],
    signal_types: [],
    car_plans: [],
    base_parts_received: [],
  };
}

/**
 * Lo que se puede elegir como parte de un conector del proyecto: una carcasa
 * de la biblioteca, o el conector de un dispositivo ("MOTEC-PDM30 · A"), que
 * trae su carcasa y el nombre de cada pin.
 */
export interface ConnectorChoice {
  key: string;
  label: string;
  /** El número de parte de la carcasa, si no es ya el `label`. */
  partNumber: string | null;
  /** Otros textos por los que encontrarla si ningún nombre coincide. */
  searchTexts: (string | null)[];
  partId: number;
  deviceConnectorId: number | null;
}

export const choiceKey = (partId: number, deviceConnectorId: number | null) =>
  deviceConnectorId != null ? `d${deviceConnectorId}` : `c${partId}`;

export function connectorChoices(library: Library): ConnectorChoice[] {
  const parts = new Map(library.parts.map((p) => [p.id, p]));
  const texts = (id: number) => [parts.get(id)?.manufacturer ?? null, parts.get(id)?.description ?? null];
  const devices = library.device_defs.flatMap((dd) =>
    dd.connectors.map((dc) => ({
      key: choiceKey(dc.connector_def_id, dc.id),
      label: `${partLabel(library, dd.part_id)} · ${dc.label}`,
      partNumber: null,
      searchTexts: [parts.get(dd.part_id)?.part_number ?? null, ...texts(dd.part_id)],
      partId: dc.connector_def_id,
      deviceConnectorId: dc.id,
    })),
  );
  // Por nombre: en el orden en que se cargaron, una parte nueva quedaba perdida al final.
  const housings = library.connector_defs
    .map((cd) => ({
      key: choiceKey(cd.part_id, null),
      label: partLabel(library, cd.part_id),
      partNumber: partNumberBeside(parts.get(cd.part_id)),
      searchTexts: texts(cd.part_id),
      partId: cd.part_id,
      deviceConnectorId: null,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return [...devices, ...housings];
}

/** El pin del dispositivo en esa vía, si el conector es de un dispositivo. */
export function devicePin(library: Library, deviceConnectorId: number | null, cavityId: string) {
  if (deviceConnectorId == null) return undefined;
  return library.device_defs
    .flatMap((dd) => dd.connectors)
    .find((c) => c.id === deviceConnectorId)
    ?.pins.find((p) => p.cavity_id === cavityId);
}

/** Su nombre ("OUT11"). */
export function devicePinName(library: Library, deviceConnectorId: number | null, cavityId: string): string | null {
  return devicePin(library, deviceConnectorId, cavityId)?.name || null;
}

/**
 * Cómo se reconoce una parte: por su nombre; si no tiene, por su número de
 * parte, y si tampoco, por su descripción. La misma regla que `Part::label` en el núcleo (los dos lados
 * se prueban con `tests/name-cases.json`).
 */
export function partName(part: Pick<Part, "id" | "name" | "part_number" | "description">): string {
  return part.name?.trim() || part.part_number.trim() || part.description?.trim() || `unnamed part #${part.id}`;
}

/** Su número de parte, cuando no es ya lo que se muestra como nombre. */
export function partNumberBeside(part: Part | undefined): string | null {
  const number = part?.part_number.trim();
  return part && number && number !== partName(part) ? number : null;
}

/** Nombre de la parte para mostrar en listas y selects ("—" si no hay parte). */
export function partLabel(library: Library, partId: number | null | undefined): string {
  if (partId == null) return "—";
  const part = library.parts.find((p) => p.id === partId);
  return part ? partName(part) : `#${partId} (not in library)`;
}

/** Nombre y número ("DT 2-way female · DT06-2S"), donde hace falta saber exactamente cuál es: hojas y compras. */
export function partNameAndNumber(library: Library, partId: number | null | undefined): string {
  const number = partNumberBeside(library.parts.find((p) => p.id === partId));
  return [partLabel(library, partId), number].filter(Boolean).join(" · ");
}
