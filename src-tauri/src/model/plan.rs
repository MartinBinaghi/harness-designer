//! Plano de un auto visto desde arriba (Martin, 2026-12-15): una imagen y cuánto
//! mide de verdad. Se carga en la biblioteca (`Library::car_plans`) y, al elegirlo
//! en un arnés, se copia en el archivo del arnés (`Project::car_view`), así viaja
//! con él y se ve aunque se abra con otra biblioteca.
//!
//! La imagen no va acá adentro sino en su propia tabla (`plan_images`, en los dos
//! tipos de archivo; ver `plan_images.rs`): pesa, y esto viaja con cada edición.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub name: String,
    /// Clave de la imagen en `plan_images`.
    pub image: String,
    /// Lo que mide en el auto todo el ancho y el alto de la imagen (mm).
    pub width_mm: f64,
    pub height_mm: f64,
}

/// Un plano de la biblioteca.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CarPlan {
    pub id: i64,
    pub plan: Plan,
}

/// El arnés sobre el plano del auto. Las medidas son mm desde la esquina de
/// arriba a la izquierda del plano.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct CarView {
    #[serde(default)]
    pub plan: Option<Plan>,
    /// Dónde puso el usuario cada nodo; los que no están siguen al anterior.
    #[serde(default)]
    pub nodes: BTreeMap<i64, [f64; 2]>,
    /// Por dónde dobla cada tramo, desde su nodo A.
    #[serde(default)]
    pub routes: BTreeMap<i64, Vec<[f64; 2]>>,
}
