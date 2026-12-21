// Espejo de los structs serde en src-tauri/src/model/project.rs.

export interface Project {
  name: string;
  harness_code: string;
  client: string | null;
  revision: string | null;
  main_connector_instance_id: number | null;
  markup_pct: number;
  default_cut_margin_pct: number;
  default_twist_pitch_factor: number;
  fill_factor: number;
  labor_hours: number;
  labor_rate_usd: number;
  /** Materiales sobre lo comprado (packs completos) en vez de lo usado. */
  cost_on_purchased: boolean;
  /** Repuesto por categoría de parte, en %; sin entrada = 0. */
  spare_pcts: Record<string, number>;
  /** Largos de corte redondeados hacia arriba a este múltiplo (mm); null = sin redondeo. */
  cut_round_mm: number | null;
  /** Dónde dejó el usuario cada bloque del esquema ("c12", "s3"…); sin entrada = acomodo automático. */
  schematic_layout: Record<string, SchematicPlace>;
  /** Caída de tensión máxima de un circuito (V) antes de que Checks avise; 0,5 por defecto. */
  voltage_drop_limit_v: number;
  /** Temperatura del aire alrededor del arnés en uso (°C), para la capacidad de los cables; 70 por defecto. */
  ambient_temperature_c: number;
}

/** Dónde dejó el usuario un bloque del esquema y, si lo eligió, por qué lado salen sus cables. */
export interface SchematicPlace {
  x: number;
  y: number;
  side?: "L" | "R";
}

export interface Node {
  id: number;
  kind: "connector_end" | "breakout" | "splice_point" | "ground_point";
  termination: "t_mold" | "adhesive_heatshrink" | "boot_straight" | "none" | null;
  /** TMoldDef si termination = "t_mold", CoveringDef si "adhesive_heatshrink", AccessoryDef (boot) si "boot_straight". */
  termination_library_part_id: number | null;
  /** Con boot recto: los tramos que salen por su lado cable (la punta chica los aprieta juntos); los demás salen por la boca grande, en el breakout. */
  termination_segment_ids: number[];
  /** Posición en el diagrama de armado; null hasta acomodarlo (a mano o con el layout automático). */
  diagram_x: number | null;
  diagram_y: number | null;
  /** Largo de la pieza de termo con adhesivo sobre el breakout (mm): solo para BOM y costo. */
  adhesive_heatshrink_length_mm: number | null;
}

export interface Segment {
  id: number;
  node_a_id: number;
  node_b_id: number;
  length_mm: number;
  twist_pitch_mm: number | null;
  covering_library_part_id: number | null;
  /** Sale de su breakout hacia atrás (hacia el conector principal) en vez de hacia adelante: diagrama y hoja de armado. */
  leaves_backward: boolean;
}

/** Una vía del conector. El contacto y el tapón no se cargan acá: salen del ConnectorDef (contacts.rs). */
export interface CavityAssignment {
  id: number;
  cavity_id: string;
  external_reference: string | null;
  /** La fuente de su circuito (salida del PDM, pin que trae el 12V de otro arnés) o donde vuelve un retorno: ver calc/electrical.rs. */
  is_source: boolean;
}

export interface ConnectorInstance {
  id: number;
  short_id: string;
  name: string;
  library_part_id: number;
  /**
   * Si es el conector de un dispositivo (ej. "MOTEC-PDM30 · A"): el
   * DeviceDefConnector de la biblioteca, que da el nombre de cada pin (OUT11,
   * AV3). `library_part_id` sigue siendo la carcasa.
   */
  device_connector_id: number | null;
  node_id: number;
  termination: string | null;
  /** AccessoryDef si termination es boot_straight/boot_90, CoveringDef si es adhesive_heatshrink. */
  termination_library_part_id: number | null;
  backshell_library_part_id: number | null;
  status: "complete" | "pending";
  is_interconnect: boolean;
  mates_with: string | null;
  /** No va en esta versión del arnés: ni él ni lo que solo existe por él se dibujan ni se arman (núcleo: model/project/built.rs). */
  hidden: boolean;
  cavities: CavityAssignment[];
}

export interface GroundPoint {
  id: number;
  short_id: string;
  name: string;
  terminal_library_part_id: number | null;
  node_id: number;
}

export interface SpliceInstance {
  id: number;
  short_id: string;
  name: string;
  library_part_id: number;
  node_id: number | null;
  segment_id: number | null;
  offset_from_end_mm: number | null;
  offset_from_node_id: number | null;
  /** Ocultado a mano: no va en esta versión del arnés, con sus cables (núcleo: model/project/built.rs). */
  hidden: boolean;
}

export interface ComponentInstance {
  id: number;
  short_id: string;
  name: string;
  library_part_id: number;
  node_id: number | null;
  segment_id: number | null;
  offset_from_end_mm: number | null;
  offset_from_node_id: number | null;
}

/** Un extremo de cable; "loose" = queda suelto en el nodo `node_id` (llega hasta ahí, no se conecta). */
export interface WireEnd {
  kind: "cavity" | "splice" | "ground" | "component" | "loose";
  cavity_assignment_id: number | null;
  splice_id: number | null;
  ground_point_id: number | null;
  component_instance_id: number | null;
  node_id: number | null;
}

export interface WireInstance {
  id: number;
  short_id: string;
  library_part_id: number;
  color: string | null;
  signal_type_id: number | null;
  specific_name: string | null;
  manual_cut_margin_pct: number | null;
  /** Largo de corte puesto a mano (mm): manda sobre el calculado por el recorrido. */
  manual_length_mm: number | null;
  label: string | null;
  /** Conductor de un cable comprado (`CableInstance`): su tipo de cable es el del cable. */
  cable_instance_id: number | null;
  /** Consumo de lo que alimenta (A), para la caída de tensión; sin cargar, en un splice lo deduce el núcleo. */
  load_current_a: number | null;
  /** Límite de la protección que lo alimenta (canal del PDM, fusible; A); sin cargar, vale el de su circuito. */
  protection_current_a: number | null;
  end_a: WireEnd;
  end_b: WireEnd;
}

/**
 * Cable comprado de varios conductores (ej. "WC1", un par trenzado): sus
 * conductores son cables del arnés, pero se corta y se compra uno solo.
 */
export interface CableInstance {
  id: number;
  short_id: string;
  /** WireDef con conductores. */
  library_part_id: number;
}

export interface TwistGroup {
  id: number;
  name: string;
  shielded: boolean;
  drain: boolean;
  wire_instance_ids: number[];
}

/** Espejo de state::HistoryStatus / state::ProjectStatus (src-tauri). El
 * historial de undo/redo vive en el backend; esto es lo que el frontend
 * consulta para habilitar/deshabilitar los botones de Undo/Redo. */
export interface HistoryStatus {
  can_undo: boolean;
  can_redo: boolean;
  /** Cambia con cada estado distinto del documento: los cálculos se vuelven a pedir cuando cambia. */
  revision: number;
}

export interface ProjectStatus extends HistoryStatus {
  loaded: boolean;
  /** Cambios sin guardar: se pregunta antes de cerrar o reemplazar el proyecto. */
  unsaved: boolean;
}

/** Elemento seleccionado, compartido entre el árbol, el inspector y las tablas de cada pantalla. */
export type Selection =
  /** Los datos del arnés (nombre, código, márgenes, costos). Hay uno solo: id 0. */
  | { kind: "project"; id: 0 }
  | { kind: "node"; id: number }
  | { kind: "segment"; id: number }
  | { kind: "connector"; id: number }
  | { kind: "ground"; id: number }
  | { kind: "splice"; id: number }
  | { kind: "component"; id: number }
  | { kind: "wire"; id: number }
  | null;

/** Espejo de checks::Finding (src-tauri). Clickear uno con `target` selecciona
 * ese elemento, igual que clickear su fila en cualquier otra pantalla. */
export interface Finding {
  severity: "error" | "warning";
  message: string;
  target: NonNullable<Selection> | null;
  /** De qué verificación sale ("Pending connectors"…), para agruparlos en Checks. */
  group: string;
  /** Si se aceptó en este arnés, la nota de por qué: sigue a la vista pero no cuenta. */
  accepted: string | null;
  /** Si se puede aceptar (lo decide el núcleo: no los que impiden guardar). */
  acceptable: boolean;
  /** El tipo de señal que se le sugiere al cable de `target`, para aplicarlo desde Checks. */
  suggested_signal_type_id: number | null;
}

/** Un error o aviso aceptado en el arnés (formato 10): se reconoce por su texto exacto. */
export interface AcceptedFinding {
  message: string;
  note: string;
}

export interface ProjectData {
  project: Project;
  nodes: Node[];
  segments: Segment[];
  connector_instances: ConnectorInstance[];
  ground_points: GroundPoint[];
  splice_instances: SpliceInstance[];
  component_instances: ComponentInstance[];
  wire_instances: WireInstance[];
  cable_instances: CableInstance[];
  twist_groups: TwistGroup[];
  accepted_findings: AcceptedFinding[];
}
