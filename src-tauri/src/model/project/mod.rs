//! Modelo en memoria de un proyecto (= un arnés). Ver ../../../../CLAUDE.md sección 4.2
//! y ../../../schema/project.sql.
//!
//! Los `library_part_id` referencian filas de la biblioteca (archivo separado);
//! no se validan acá, es responsabilidad de la capa de chequeos (etapa 2).

mod built;
mod dangling;
mod load;
mod names;
mod save;
#[cfg(test)]
pub(crate) mod test_fixtures;

pub use built::{as_built, hidden, Hidden};
pub use dangling::{dangling_references, DanglingItem};
pub use load::load;
pub use save::save;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Project {
    pub name: String,
    pub harness_code: String,
    pub client: Option<String>,
    pub revision: Option<String>,
    pub main_connector_instance_id: Option<i64>,
    pub markup_pct: f64,
    pub default_cut_margin_pct: f64,
    pub default_twist_pitch_factor: f64,
    pub fill_factor: f64,
    pub labor_hours: f64,
    pub labor_rate_usd: f64,
    /// Materiales sobre lo comprado (packs completos) en vez de sobre lo usado (plan 5.4).
    pub cost_on_purchased: bool,
    /// Repuesto por categoría de parte (`Part::category`), en %; sin entrada = 0 (plan 5.4).
    pub spare_pcts: BTreeMap<String, f64>,
    /// Largos de corte redondeados hacia arriba a este múltiplo (mm); `None` = sin redondeo.
    #[serde(default)]
    pub cut_round_mm: Option<f64>,
    /// Posición de cada bloque del esquema que el usuario acomodó (clave "c12", "s3"…);
    /// los que no están van donde los pone el acomodo automático.
    #[serde(default)]
    pub schematic_layout: BTreeMap<String, SchematicPlace>,
    /// Caída de tensión máxima de un circuito (V) antes de que Checks avise.
    #[serde(default = "default_voltage_drop_limit_v")]
    pub voltage_drop_limit_v: f64,
    /// Temperatura del aire alrededor del arnés en uso (°C): con ella se calcula
    /// la capacidad de los cables (`calc::capacity`).
    #[serde(default = "default_ambient_temperature_c")]
    pub ambient_temperature_c: f64,
}

/// 0,5 V: lo que admite la FAA AC 43.13-1B (tabla 11-6) para 14 V con carga continua.
pub const DEFAULT_VOLTAGE_DROP_LIMIT_V: f64 = 0.5;

fn default_voltage_drop_limit_v() -> f64 {
    DEFAULT_VOLTAGE_DROP_LIMIT_V
}

/// 70 °C: la que supone la FAA AC 43.13-1B en su tabla 11-9; Martin la usa
/// también para el arnés de motor (ver la bitácora del 2026-11-19).
pub const DEFAULT_AMBIENT_TEMPERATURE_C: f64 = 70.0;

fn default_ambient_temperature_c() -> f64 {
    DEFAULT_AMBIENT_TEMPERATURE_C
}

/// Dónde dejó el usuario un bloque del esquema y, si lo eligió, por qué lado
/// salen sus cables ("L" o "R"; sin elegir, el que mira al otro bloque).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SchematicPlace {
    pub x: f64,
    pub y: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Node {
    pub id: i64,
    pub kind: String,
    pub termination: Option<String>,
    /// `TMoldDef` si `termination = "t_mold"`, `CoveringDef` si es
    /// "adhesive_heatshrink", `AccessoryDef` (un boot) si es "boot_straight".
    pub termination_library_part_id: Option<i64>,
    /// Con boot recto: los tramos que salen por su lado cable (la punta chica
    /// los aprieta juntos); los demás salen por la boca grande, que queda en el
    /// breakout. Ordenados por id.
    pub termination_segment_ids: Vec<i64>,
    /// Posición en el diagrama de armado (no escalado, plan 10.2). `None` hasta
    /// que se acomoda a mano o con el layout automático.
    pub diagram_x: Option<f64>,
    pub diagram_y: Option<f64>,
    /// Largo de la pieza de termo con adhesivo sobre el breakout. Va encima de
    /// los termos de los tramos que llegan: solo cuenta para el BOM y el costo.
    pub adhesive_heatshrink_length_mm: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Segment {
    pub id: i64,
    pub node_a_id: i64,
    pub node_b_id: i64,
    pub length_mm: f64,
    pub twist_pitch_mm: Option<f64>,
    pub covering_library_part_id: Option<i64>,
    /// Sale de su breakout hacia atrás (hacia el conector principal, al lado
    /// del tramo que llega) en vez de hacia adelante. Solo cambia cómo se
    /// dibuja: diagrama de armado y hoja de armado.
    pub leaves_backward: bool,
}

/// Una vía del conector en el proyecto. El contacto (vía con cable) y el tapón
/// (vía sin usar) no se cargan acá: salen del ConnectorDef de la biblioteca
/// (ver contacts.rs).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CavityAssignment {
    pub id: i64,
    pub cavity_id: String,
    pub external_reference: Option<String>,
    /// La fuente de su circuito: la corriente entra al arnés por acá (salida del
    /// PDM, pin que trae el 12V de otro arnés), o un retorno vuelve por acá. Con
    /// ella se sabe qué cables alimentan cada splice (ver `calc::electrical`).
    pub is_source: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ConnectorInstance {
    pub id: i64,
    pub short_id: String,
    pub name: String,
    pub library_part_id: i64,
    /// Si el conector es el de un dispositivo (ej. "PDM30 · A"): el
    /// DeviceDefConnector de la biblioteca, que da el nombre de cada pin (OUT11,
    /// AV3). `library_part_id` sigue siendo la carcasa (su ConnectorDef).
    pub device_connector_id: Option<i64>,
    pub node_id: i64,
    pub termination: Option<String>,
    /// `AccessoryDef` si `termination` es boot_straight/boot_90, `CoveringDef` si es adhesive_heatshrink.
    pub termination_library_part_id: Option<i64>,
    pub backshell_library_part_id: Option<i64>,
    pub status: String,
    pub is_interconnect: bool,
    pub mates_with: Option<String>,
    /// No va en esta versión del arnés (formato 11): ni él ni lo que solo existe
    /// por él aparecen en las hojas ni se arman (`built.rs`).
    #[serde(default)]
    pub hidden: bool,
    pub cavities: Vec<CavityAssignment>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GroundPoint {
    pub id: i64,
    pub short_id: String,
    pub name: String,
    pub terminal_library_part_id: Option<i64>,
    pub node_id: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpliceInstance {
    pub id: i64,
    pub short_id: String,
    /// Nombre para reconocerlo (ej. "Bobinas pin 2"), como el de las masas.
    #[serde(default)]
    pub name: String,
    pub library_part_id: i64,
    pub node_id: Option<i64>,
    pub segment_id: Option<i64>,
    pub offset_from_end_mm: Option<f64>,
    pub offset_from_node_id: Option<i64>,
    /// Ocultado a mano (formato 12): no va en esta versión del arnés, ni sus cables (`built.rs`).
    #[serde(default)]
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComponentInstance {
    pub id: i64,
    pub short_id: String,
    pub name: String,
    pub library_part_id: i64,
    pub node_id: Option<i64>,
    pub segment_id: Option<i64>,
    pub offset_from_end_mm: Option<f64>,
    pub offset_from_node_id: Option<i64>,
}

/// Un extremo de cable: `kind` dice cuál de los ids aplica. "loose" = queda
/// suelto en el nodo `node_id`: llega hasta ahí (tiene recorrido y largo)
/// pero no se conecta a nada.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WireEnd {
    pub kind: String,
    pub cavity_assignment_id: Option<i64>,
    pub splice_id: Option<i64>,
    pub ground_point_id: Option<i64>,
    pub component_instance_id: Option<i64>,
    pub node_id: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WireInstance {
    pub id: i64,
    pub short_id: String,
    pub library_part_id: i64,
    pub color: Option<String>,
    pub signal_type_id: Option<i64>,
    pub specific_name: Option<String>,
    pub manual_cut_margin_pct: Option<f64>,
    /// Largo de corte puesto a mano (mm): manda sobre el calculado por el
    /// recorrido (destino sin recorrido dibujado, o corrección del taller).
    pub manual_length_mm: Option<f64>,
    pub label: Option<String>,
    /// Conductor de un cable comprado (`CableInstance`): su tipo de cable es el del cable.
    pub cable_instance_id: Option<i64>,
    /// Consumo real de lo que alimenta (A), para la caída de tensión. Sin cargar,
    /// en un splice se deduce de los otros cables (ver `calc::electrical`).
    #[serde(default)]
    pub load_current_a: Option<f64>,
    /// Límite de la protección que lo alimenta (canal del PDM, fusible; A): el
    /// cable y el contacto lo tienen que aguantar. Sin cargar, vale el de su circuito.
    #[serde(default)]
    pub protection_current_a: Option<f64>,
    pub end_a: WireEnd,
    pub end_b: WireEnd,
}

/// Cable comprado de varios conductores (ej. "WC1", un par trenzado de
/// termocupla): sus conductores son cables del arnés, pero se corta y se compra
/// uno solo, del largo del conductor más largo, y en el mazo es un solo elemento.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CableInstance {
    pub id: i64,
    pub short_id: String,
    /// `WireDef` con conductores.
    pub library_part_id: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TwistGroup {
    pub id: i64,
    pub name: String,
    pub shielded: bool,
    pub drain: bool,
    pub wire_instance_ids: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProjectData {
    pub project: Project,
    pub nodes: Vec<Node>,
    pub segments: Vec<Segment>,
    pub connector_instances: Vec<ConnectorInstance>,
    pub ground_points: Vec<GroundPoint>,
    pub splice_instances: Vec<SpliceInstance>,
    pub component_instances: Vec<ComponentInstance>,
    pub wire_instances: Vec<WireInstance>,
    pub cable_instances: Vec<CableInstance>,
    pub twist_groups: Vec<TwistGroup>,
    /// Errores y avisos de Checks aceptados en este arnés (formato 10).
    #[serde(default)]
    pub accepted_findings: Vec<AcceptedFinding>,
}

/// Un error o aviso de Checks que se aceptó, con por qué (Martin, 2026-11-26:
/// "se crimpa 18 AWG igual"). Se reconoce por su texto exacto: si cambia (otro
/// valor, otro nombre), vuelve a aparecer y hay que mirarlo de nuevo.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AcceptedFinding {
    pub message: String,
    pub note: String,
}

/// Cómo se llama un arnés nuevo hasta que se le pone nombre: al guardarlo así,
/// toma el del archivo.
pub const NEW_HARNESS_NAME: &str = "New harness";

impl ProjectData {
    /// Proyecto nuevo, vacío, con los valores por defecto del plan (margen 10%,
    /// paso de trenzado 8 × D_bundle, llenado 0,75, markup 0%).
    pub fn empty() -> Self {
        ProjectData {
            project: Project {
                name: NEW_HARNESS_NAME.into(),
                harness_code: String::new(),
                client: None,
                revision: None,
                main_connector_instance_id: None,
                markup_pct: 0.0,
                default_cut_margin_pct: 10.0,
                default_twist_pitch_factor: 8.0,
                fill_factor: 0.75,
                labor_hours: 0.0,
                labor_rate_usd: 0.0,
                cost_on_purchased: false,
                spare_pcts: BTreeMap::new(),
                cut_round_mm: None,
                schematic_layout: Default::default(),
                voltage_drop_limit_v: DEFAULT_VOLTAGE_DROP_LIMIT_V,
                ambient_temperature_c: DEFAULT_AMBIENT_TEMPERATURE_C,
            },
            nodes: vec![],
            segments: vec![],
            connector_instances: vec![],
            ground_points: vec![],
            splice_instances: vec![],
            component_instances: vec![],
            wire_instances: vec![],
            cable_instances: vec![],
            twist_groups: vec![],
            accepted_findings: vec![],
        }
    }
}
