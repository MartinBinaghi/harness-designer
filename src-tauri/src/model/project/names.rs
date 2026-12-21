//! Cómo se nombra un conector, splice, masa o componente donde hay que
//! reconocerlo (mensajes de Checks): por su nombre; el ID (X1, SP3) es un código
//! interno y se usa solo si no tiene nombre (Martin, 2026-11-26). Un splice lleva
//! "SP: " adelante, para que se sepa que es un splice ("SP: 12V+ INJ"). La pantalla
//! y las hojas usan la misma regla (`src/logic/names.ts`); los dos lados se
//! prueban con los mismos casos (`tests/name-cases.json`), así no se separan.

use super::{ComponentInstance, ConnectorInstance, GroundPoint, SpliceInstance};

fn name_or_id<'a>(name: &'a str, short_id: &'a str) -> &'a str {
    match name.trim() {
        "" => short_id,
        name => name,
    }
}

impl ConnectorInstance {
    /// Su nombre, o el ID si no tiene ("Motor").
    pub fn label(&self) -> &str {
        name_or_id(&self.name, &self.short_id)
    }

    /// Una vía: "Motor:EE".
    pub fn pin_label(&self, cavity_id: &str) -> String {
        format!("{}:{cavity_id}", self.label())
    }
}

impl SpliceInstance {
    /// "SP: 12V+ INJ", o el ID si no tiene nombre ("SP3").
    pub fn label(&self) -> String {
        match self.name.trim() {
            "" => self.short_id.clone(),
            name => format!("SP: {name}"),
        }
    }
}

impl GroundPoint {
    /// Su nombre, o el ID si no tiene ("GND").
    pub fn label(&self) -> &str {
        name_or_id(&self.name, &self.short_id)
    }
}

impl ComponentInstance {
    /// Su nombre, o el ID si no tiene ("CAN termination").
    pub fn label(&self) -> &str {
        name_or_id(&self.name, &self.short_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    /// Un caso de `tests/name-cases.json`, el mismo que prueba `src/logic/names.ts`.
    #[derive(Deserialize)]
    struct Case {
        kind: String,
        name: String,
        /// Solo las partes: además del nombre, su número de parte.
        part_number: Option<String>,
        short_id: String,
        cavity_id: Option<String>,
        description: Option<String>,
        label: String,
    }

    #[test]
    fn names_match_the_cases_shared_with_the_screen() {
        let cases: Vec<Case> =
            serde_json::from_str(include_str!("../../../../tests/name-cases.json")).unwrap();
        assert!(cases.len() >= 8);
        for c in cases {
            let connector = ConnectorInstance {
                id: 1,
                short_id: c.short_id.clone(),
                name: c.name.clone(),
                library_part_id: 1,
                device_connector_id: None,
                node_id: 1,
                termination: None,
                termination_library_part_id: None,
                backshell_library_part_id: None,
                status: "complete".into(),
                is_interconnect: false,
                mates_with: None,
                hidden: false,
                cavities: Vec::new(),
            };
            let label = match c.kind.as_str() {
                "connector" => connector.label().to_string(),
                "pin" => connector.pin_label(c.cavity_id.as_deref().unwrap()),
                "splice" => SpliceInstance {
                    id: 1,
                    short_id: c.short_id.clone(),
                    name: c.name.clone(),
                    library_part_id: 1,
                    node_id: Some(1),
                    segment_id: None,
                    offset_from_end_mm: None,
                    offset_from_node_id: None,
                    hidden: false,
                }
                .label(),
                "ground" => GroundPoint {
                    id: 1,
                    short_id: c.short_id.clone(),
                    name: c.name.clone(),
                    terminal_library_part_id: None,
                    node_id: 1,
                }
                .label()
                .to_string(),
                "component" => ComponentInstance {
                    id: 1,
                    short_id: c.short_id.clone(),
                    name: c.name.clone(),
                    library_part_id: 1,
                    node_id: Some(1),
                    segment_id: None,
                    offset_from_end_mm: None,
                    offset_from_node_id: None,
                }
                .label()
                .to_string(),
                "part" => crate::model::library::Part {
                    id: c.short_id.parse().unwrap(),
                    part_number: c.part_number.clone().unwrap_or_default(),
                    name: Some(c.name.clone()),
                    manufacturer: None,
                    description: c.description.clone(),
                    category: "connector".into(),
                    purchase_unit: "unit".into(),
                    qty_per_pack: 1.0,
                    price_usd: None,
                    price_date: None,
                }
                .label(),
                other => panic!("unknown kind {other}"),
            };
            assert_eq!(label, c.label, "{} {:?} {}", c.kind, c.name, c.short_id);
        }
    }
}
