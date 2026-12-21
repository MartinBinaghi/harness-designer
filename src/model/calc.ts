// Espejo de los structs serde en src-tauri/src/calc.rs.

/**
 * Lo que un cable recorre de un segmento (`topology::RouteLeg`): de `start_mm`
 * a `end_mm`, medidos desde su nodo A. Menos que el segmento entero si el cable
 * termina en un splice o componente sobre él; `straight`: ese pedazo va derecho.
 */
export interface RouteLeg {
  segment_id: number;
  start_mm: number;
  end_mm: number;
  straight: boolean;
}

export interface WireCutLength {
  wire_id: number;
  length_with_twist_mm: number;
  margin_pct: number;
  twist_min_margin_pct: number;
  cut_length_mm: number;
  /** El largo de corte se puso a mano. */
  manual: boolean;
}

export interface BomRow {
  library_part_id: number;
  category: string;
  /** Cómo se reconoce la parte. */
  part_name: string;
  /** Su número de parte, para comprarla, si no es lo que ya dice `part_name`. */
  part_number: string | null;
  quantity_needed: number;
  /** Repuesto por categoría (% del proyecto). */
  spare: number;
  unit: string;
  quantity_to_buy: number;
  unit_price_usd: number | null;
  subtotal_usd: number | null;
  price_date: string | null;
}

export interface CostSummary {
  materials_usd: number;
  labor_usd: number;
  markup_usd: number;
  total_usd: number;
}

export interface CoveringFit {
  library_part_id: number;
  supplied_diameter_mm: number;
  shrunk_diameter_mm: number;
  fits: boolean;
}

export interface SegmentDiameterInfo {
  segment_id: number;
  /** Los cables que pasan por el tramo. */
  wire_ids: number[];
  bundle_diameter_mm: number;
  final_diameter_mm: number;
  covering_options: CoveringFit[];
}

export interface BootFit {
  library_part_id: number;
  connector_compatible: boolean;
  cable_side_ok: boolean;
  fits: boolean;
}

export interface ConnectorTerminationInfo {
  connector_instance_id: number;
  boot_options: BootFit[];
}

export interface TMoldLegFit {
  segment_id: number;
  diameter_mm: number;
  fits: boolean;
}

export interface TMoldFit {
  library_part_id: number;
  leg_fits: TMoldLegFit[];
  fits: boolean;
}

export interface BreakoutTerminationInfo {
  node_id: number;
  /** Con molde en T; vacío con boot recto. */
  t_mold_options: TMoldFit[];
  /** Con boot recto (sobre el tramo elegido); vacío con molde en T. */
  boot_options: BootFit[];
  /** Con boot recto: los tramos que salen juntos por su punta, y el diámetro de todos en un mazo. */
  boot_tip: { segment_ids: number[]; diameter_mm: number } | null;
}

export interface SpliceOutputGaugeFit {
  wire_def_part_id: number;
  gauge: string;
  fits: boolean;
}

export interface SpliceOutputGaugeInfo {
  splice_instance_id: number;
  combined_mm2: number;
  options: SpliceOutputGaugeFit[];
}

/** Tramo de termo de un segmento: largo − patas de boots/moldes + solape. */
export interface CoveringCut {
  segment_id: number;
  /** El asignado al segmento o, si no tiene, el sugerido; null si ninguno sirve. */
  library_part_id: number | null;
  suggested: boolean;
  segment_length_mm: number;
  legs_mm: number;
  overlap_mm: number;
  cut_length_mm: number;
}

/** Largo de corte de un cable comprado: el de su conductor más largo (se corta una vez). */
export interface CableCutLength {
  cable_id: number;
  cut_length_mm: number;
}

export interface CostReport {
  cut_list: WireCutLength[];
  cable_cut_list: CableCutLength[];
  bom: BomRow[];
  cost_summary: CostSummary;
  segment_diameters: SegmentDiameterInfo[];
  connector_terminations: ConnectorTerminationInfo[];
  breakout_terminations: BreakoutTerminationInfo[];
  splice_output_gauges: SpliceOutputGaugeInfo[];
  covering_cuts: CoveringCut[];
}

/** "Termina en" de una vía con cable, calculado por el núcleo (`pin_destinations`). */
export interface PinDestinations {
  cavity_assignment_id: number;
  ends: import("./project").WireEnd[];
  via_splices: number[];
}

/**
 * Calibres ya interpretados por el núcleo (`gauge_facts`), para elegir el tipo
 * de un cable nuevo con el mismo criterio que los chequeos. Las claves son ids
 * en texto (así llegan en JSON).
 */
export interface GaugeFacts {
  /** Tipo de cable → sección (mm²); null si su calibre no se entiende. */
  wire_mm2: Record<string, number | null>;
  /** Conector → tamaño de contacto → rango (mm²) de cada contacto usable; null = desconocido. */
  contact_ranges: Record<string, Record<string, ([number, number] | null)[]>>;
}

/** Carga eléctrica de un cable (ver `calc/electrical.rs`). */
export interface WireElectrical {
  wire_id: number;
  /** Consumo (A): el cargado, o el deducido en un splice. */
  load_a: number | null;
  /** Si el consumo se dedujo: el splice donde es la suma de los otros cables. */
  load_from_splice_id: number | null;
  /** El consumo deducido es su parte de varios en paralelo, repartida según la resistencia. */
  load_split: boolean;
  /** Límite de la protección que lo alimenta (A): el cargado o el de su circuito. */
  protection_a: number | null;
  protection_from_circuit: boolean;
  /** Capacidad donde pasa (A): al aire, con la temperatura del arnés y el mazo más exigente (calc/capacity.rs). */
  max_current_a: number | null;
  /** Por qué no hay capacidad. */
  capacity_limit: "no_library_data" | "too_hot" | "beyond_curves" | "no_route" | null;
  /** El mazo que limita la capacidad; segment_id null = va solo, al aire. */
  bundle: {
    segment_id: number | null;
    /** Largo del pedazo (mm) si un splice o componente parte el tramo; null: el tramo entero. */
    piece_mm: number | null;
    wires: number;
    loaded: number;
    factor: number;
  } | null;
  resistance_mohm_per_m: number | null;
  /** Caída en este cable (V). */
  drop_v: number | null;
  /** Caída desde la fuente del circuito hasta la punta de este cable (V). */
  circuit_drop_v: number | null;
  /** Su punta es donde se consume (no alimenta a otro splice). */
  ends_at_load: boolean;
}

export interface CavityElectrical {
  cavity_assignment_id: number;
  connector_instance_id: number;
  load_a: number | null;
  protection_a: number | null;
  contact_part_id: number | null;
  max_current_a: number | null;
}

/** Splice donde no se puede saber cuánto lleva cada cable (Checks lo explica). */
export type SpliceIssue =
  | { kind: "no_source"; splice_id: number }
  | { kind: "several_ways"; splice_id: number }
  | { kind: "missing_loads"; splice_id: number; wire_ids: number[] }
  | { kind: "missing_share"; splice_id: number; wire_ids: number[] }
  | { kind: "unbalanced"; splice_id: number; in_a: number; out_a: number };

/** Vía con varios cables, después de la fuente, a la que llega la corriente por cables sin consumo. */
export interface PinIssue {
  cavity_assignment_id: number;
  wire_ids: number[];
}

export interface ElectricalReport {
  wires: WireElectrical[];
  cavities: CavityElectrical[];
  splice_issues: SpliceIssue[];
  pin_issues: PinIssue[];
}

/** Todo lo que el núcleo calcula para una revisión (comando `calc_results`). */
export interface CalcResults {
  report: CostReport;
  findings: import("./project").Finding[];
  destinations: PinDestinations[];
  gauges: GaugeFacts;
  electrical: ElectricalReport;
  /** Lo que no va en esta versión del arnés (conectores ocultos y lo que solo existe por ellos): no se dibuja. */
  hidden: Hidden;
}

/** Ids de lo oculto; las cuentas ya vienen sin eso. */
export interface Hidden {
  connector_ids: number[];
  wire_ids: number[];
  splice_ids: number[];
  ground_ids: number[];
  segment_ids: number[];
  node_ids: number[];
}
