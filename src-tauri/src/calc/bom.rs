//! Lista de materiales y costo (plan 8.2 y 8.3).

use super::{cable_cut_list, covering_cut_list, cut_list};
use crate::model::library::{Library, Part};
use crate::model::project::{Project, ProjectData};
use crate::part_uses::{part_uses, PartKind};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BomRow {
    pub library_part_id: i64,
    pub category: String,
    /// Cómo se reconoce la parte (`Part::label`).
    pub part_name: String,
    /// El número de parte, para comprarla, si no es lo que ya dice `part_name`.
    pub part_number: Option<String>,
    /// Cantidad usada: unidades, o metros para partes de tipo "wire".
    pub quantity_needed: f64,
    /// Repuesto (% de la categoría, en unidades enteras si la parte va por unidad).
    pub spare: f64,
    pub unit: String,
    /// Usado + repuesto, redondeado hacia arriba al múltiplo de `qty_per_pack`.
    pub quantity_to_buy: f64,
    pub unit_price_usd: Option<f64>,
    /// Sobre lo usado (`(necesario + repuesto) × precio`) o, si el proyecto lo
    /// pide, sobre lo comprado (`a comprar × precio`).
    pub subtotal_usd: Option<f64>,
    pub price_date: Option<String>,
}

fn round_up_to_pack(quantity_needed: f64, qty_per_pack: f64) -> f64 {
    if qty_per_pack <= 0.0 {
        return quantity_needed;
    }
    (quantity_needed / qty_per_pack).ceil() * qty_per_pack
}

fn bom_row(project: &Project, part: &Part, quantity_needed: f64) -> BomRow {
    let spare_pct = project
        .spare_pcts
        .get(&part.category)
        .copied()
        .unwrap_or(0.0);
    let spare = quantity_needed * spare_pct / 100.0;
    let spare = if part.purchase_unit == "meter" {
        spare
    } else {
        spare.ceil()
    };
    let quantity_to_buy = round_up_to_pack(quantity_needed + spare, part.qty_per_pack);
    let billed = if project.cost_on_purchased {
        quantity_to_buy
    } else {
        quantity_needed + spare
    };
    BomRow {
        library_part_id: part.id,
        category: part.category.clone(),
        part_name: part.label(),
        part_number: part.number_besides_label(),
        quantity_needed,
        spare,
        unit: part.purchase_unit.clone(),
        quantity_to_buy,
        unit_price_usd: part.price_usd,
        subtotal_usd: part.price_usd.map(|price| price * billed),
        price_date: part.price_date.clone(),
    }
}

/// Una parte que el arnés usa y la biblioteca abierta no tiene (Checks lo muestra
/// como error): va igual, para que a la lista no le falten renglones sin que se note.
fn missing_row(part_id: i64, by_length: bool, quantity_needed: f64) -> BomRow {
    BomRow {
        library_part_id: part_id,
        category: "not in the library".into(),
        part_name: format!("Missing part #{part_id}"),
        part_number: None,
        quantity_needed,
        spare: 0.0,
        unit: if by_length { "meter" } else { "unit" }.into(),
        quantity_to_buy: quantity_needed,
        unit_price_usd: None,
        subtotal_usd: None,
        price_date: None,
    }
}

/// BOM agrupado por parte de biblioteca (plan 8.2), con el repuesto por
/// categoría del proyecto (plan 5.4).
pub fn bill_of_materials(data: &ProjectData, library: &Library) -> Vec<BomRow> {
    let mut quantities: HashMap<i64, f64> = HashMap::new();

    for connector in &data.connector_instances {
        *quantities.entry(connector.library_part_id).or_default() += 1.0;
        if let Some(id) = connector.backshell_library_part_id {
            *quantities.entry(id).or_default() += 1.0;
        }
        // Contacto en cada vía con cable, tapón en cada vía sin usar (del ConnectorDef).
        for cavity in &connector.cavities {
            let part = crate::contacts::cavity_contact(data, library, connector, cavity)
                .or_else(|| crate::contacts::cavity_seal_plug(data, library, connector, cavity));
            if let Some(id) = part {
                *quantities.entry(id).or_default() += 1.0;
            }
        }
    }
    for ground in &data.ground_points {
        if let Some(id) = ground.terminal_library_part_id {
            *quantities.entry(id).or_default() += 1.0;
        }
    }
    for splice in &data.splice_instances {
        *quantities.entry(splice.library_part_id).or_default() += 1.0;
    }
    // Boots y moldes en T elegidos, y la pieza de termo con adhesivo de cada
    // conector (largo de su ConnectorDef) y de cada breakout (largo del nodo).
    for connector in &data.connector_instances {
        let Some(id) = connector.termination_library_part_id else {
            continue;
        };
        match connector.termination.as_deref() {
            Some("boot_straight") | Some("boot_90") => *quantities.entry(id).or_default() += 1.0,
            Some("adhesive_heatshrink") => {
                let length = library
                    .connector_defs
                    .iter()
                    .find(|d| d.part_id == connector.library_part_id)
                    .and_then(|d| d.adhesive_heatshrink_length_mm);
                if let Some(mm) = length {
                    *quantities.entry(id).or_default() += mm / 1000.0;
                }
            }
            _ => {}
        }
    }
    for node in &data.nodes {
        let Some(id) = node.termination_library_part_id else {
            continue;
        };
        match node.termination.as_deref() {
            Some("t_mold") | Some("boot_straight") => *quantities.entry(id).or_default() += 1.0,
            Some("adhesive_heatshrink") => {
                if let Some(mm) = node.adhesive_heatshrink_length_mm {
                    *quantities.entry(id).or_default() += mm / 1000.0;
                }
            }
            _ => {}
        }
    }
    for cut in covering_cut_list(data, library) {
        if let Some(id) = cut.library_part_id {
            *quantities.entry(id).or_default() += cut.cut_length_mm / 1000.0;
        }
    }
    for component in &data.component_instances {
        *quantities.entry(component.library_part_id).or_default() += 1.0;
    }
    // Cables sueltos por su largo; un cable comprado, una vez, del largo de su
    // conductor más largo (no la suma de sus conductores).
    let wire_cuts = cut_list(data, library);
    for cut in &wire_cuts {
        let Some(wire) = data.wire_instances.iter().find(|w| w.id == cut.wire_id) else {
            continue;
        };
        if wire.cable_instance_id.is_none() {
            *quantities.entry(wire.library_part_id).or_default() += cut.cut_length_mm / 1000.0;
        }
    }
    for cut in cable_cut_list(data, &wire_cuts) {
        if let Some(cable) = data.cable_instances.iter().find(|c| c.id == cut.cable_id) {
            *quantities.entry(cable.library_part_id).or_default() += cut.cut_length_mm / 1000.0;
        }
    }

    let by_length: HashSet<i64> = part_uses(data)
        .into_iter()
        .filter(|u| matches!(u.kind, PartKind::Wire | PartKind::Covering))
        .map(|u| u.part_id)
        .collect();
    let mut rows: Vec<BomRow> = quantities
        .into_iter()
        .map(
            |(part_id, qty)| match library.parts.iter().find(|p| p.id == part_id) {
                Some(part) => bom_row(&data.project, part, qty),
                None => missing_row(part_id, by_length.contains(&part_id), qty),
            },
        )
        .collect();
    rows.sort_by(|a, b| {
        a.category
            .cmp(&b.category)
            .then(a.part_name.cmp(&b.part_name))
    });
    rows
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CostSummary {
    pub materials_usd: f64,
    pub labor_usd: f64,
    pub markup_usd: f64,
    pub total_usd: f64,
}

/// Costos totales (plan 8.3): materiales sobre lo usado + mano de obra +
/// markup opcional (0% por defecto), todo en USD.
pub fn cost_summary(project: &Project, bom: &[BomRow]) -> CostSummary {
    let materials_usd: f64 = bom.iter().filter_map(|r| r.subtotal_usd).sum();
    let labor_usd = project.labor_hours * project.labor_rate_usd;
    let markup_usd = (materials_usd + labor_usd) * project.markup_pct / 100.0;
    CostSummary {
        materials_usd,
        labor_usd,
        markup_usd,
        total_usd: materials_usd + labor_usd + markup_usd,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use crate::calc::test_fixtures::*;

    #[test]
    fn bom_counts_connectors_contacts_and_wire_meterage() {
        let data = one_segment_project(1000.0, Some(1_000_000.0));

        let mut library = Library::default();
        // El contacto sale del conector de la biblioteca, uno por vía con cable.
        library
            .connector_defs
            .push(crate::model::library::ConnectorDef {
                contact_part_id: Some(200),
                ..connector_def_with_series(10, "AMP", "CE")
            });
        library
            .contact_defs
            .push(crate::model::library::ContactDef {
                part_id: 200,
                gender: "female".into(),
                contact_size: "20".into(),
                gauge_min: None,
                gauge_max: None,
                max_current_a: None,
            });
        library.parts = vec![
            part(10, "connector", 1.0, Some(5.0)),
            part(100, "wire", 100.0, Some(0.5)),
            part(200, "contact", 50.0, Some(0.2)),
        ];
        library.wire_defs.push(wire_def(100, 2.0, None));

        let bom = bill_of_materials(&data, &library);

        let connector_row = bom.iter().find(|r| r.library_part_id == 10).unwrap();
        assert_eq!(connector_row.quantity_needed, 2.0); // X1 y X2 usan la misma parte
        assert_eq!(connector_row.quantity_to_buy, 2.0);

        let contact_row = bom.iter().find(|r| r.library_part_id == 200).unwrap();
        assert_eq!(contact_row.quantity_needed, 2.0); // el cable va de X1 a X2: un contacto en cada punta
        assert_eq!(contact_row.quantity_to_buy, 50.0); // redondeado al pack

        let wire_row = bom.iter().find(|r| r.library_part_id == 100).unwrap();
        assert!(wire_row.quantity_needed > 1.0); // 1000mm + 10% margen, en metros
        assert!(wire_row.subtotal_usd.unwrap() > 0.0);
    }

    #[test]
    fn bom_adds_spare_by_category_and_can_bill_what_is_bought() {
        let mut data = one_segment_project(1000.0, Some(1_000_000.0));
        data.project.spare_pcts = [("connector".to_string(), 10.0)].into();
        let library = Library {
            parts: vec![part(10, "connector", 5.0, Some(2.0))],
            ..Default::default()
        };

        let row = bill_of_materials(&data, &library).remove(0);
        assert_eq!(row.quantity_needed, 2.0);
        assert_eq!(row.spare, 1.0); // 10% de 2 conectores, redondeado a uno entero
        assert_eq!(row.quantity_to_buy, 5.0); // 3 redondeado al pack de 5
        assert_eq!(row.subtotal_usd, Some(6.0)); // sobre lo usado: 3 × 2

        data.project.cost_on_purchased = true;
        let row = bill_of_materials(&data, &library).remove(0);
        assert_eq!(row.subtotal_usd, Some(10.0)); // sobre lo comprado: 5 × 2
    }

    #[test]
    fn bom_adds_the_adhesive_heatshrink_piece_of_each_connector() {
        let mut data = one_segment_project(1000.0, Some(1_000_000.0));
        data.connector_instances[0].termination = Some("adhesive_heatshrink".into());
        data.connector_instances[0].termination_library_part_id = Some(7);
        let mut library = Library {
            parts: vec![part(7, "covering", 1.0, None)],
            ..Default::default()
        };
        library
            .connector_defs
            .push(crate::model::library::ConnectorDef {
                adhesive_heatshrink_length_mm: Some(40.0),
                ..connector_def_with_series(10, "AMP", "CE")
            });
        let row = bill_of_materials(&data, &library)
            .into_iter()
            .find(|r| r.library_part_id == 7)
            .unwrap();
        assert_eq!(row.quantity_needed, 0.04); // una pieza de 40 mm (solo X1 tiene termo con adhesivo)
    }

    #[test]
    fn bom_adds_the_adhesive_heatshrink_piece_of_a_breakout() {
        let mut data = one_segment_project(1000.0, Some(1_000_000.0));
        data.nodes[1].termination = Some("adhesive_heatshrink".into());
        data.nodes[1].termination_library_part_id = Some(7);
        data.nodes[1].adhesive_heatshrink_length_mm = Some(60.0);
        let library = Library {
            parts: vec![part(7, "covering", 1.0, None)],
            ..Default::default()
        };
        let row = bill_of_materials(&data, &library)
            .into_iter()
            .find(|r| r.library_part_id == 7)
            .unwrap();
        assert_eq!(row.quantity_needed, 0.06);
    }

    #[test]
    fn cost_summary_adds_labor_and_optional_markup() {
        let project = Project {
            name: "T".into(),
            harness_code: "T-01".into(),
            client: None,
            revision: None,
            main_connector_instance_id: None,
            markup_pct: 20.0,
            default_cut_margin_pct: 10.0,
            default_twist_pitch_factor: 8.0,
            fill_factor: 0.75,
            labor_hours: 2.0,
            labor_rate_usd: 25.0,
            cost_on_purchased: false,
            spare_pcts: Default::default(),
            cut_round_mm: None,
            schematic_layout: Default::default(),
            voltage_drop_limit_v: crate::model::project::DEFAULT_VOLTAGE_DROP_LIMIT_V,
            ambient_temperature_c: crate::model::project::DEFAULT_AMBIENT_TEMPERATURE_C,
        };
        let bom = vec![BomRow {
            library_part_id: 1,
            category: "wire".into(),
            part_name: "P1".into(),
            part_number: None,
            quantity_needed: 10.0,
            spare: 0.0,
            unit: "meter".into(),
            quantity_to_buy: 10.0,
            unit_price_usd: Some(1.0),
            subtotal_usd: Some(10.0),
            price_date: None,
        }];

        let summary = cost_summary(&project, &bom);
        assert_eq!(summary.materials_usd, 10.0);
        assert_eq!(summary.labor_usd, 50.0);
        assert_eq!(summary.markup_usd, 12.0); // 20% de (10 + 50)
        assert_eq!(summary.total_usd, 72.0);
    }

    #[test]
    fn a_bought_cable_is_one_bundle_element_and_is_bought_once() {
        use crate::calc::{bundle_diameter_mm, cable_cut_list};
        use crate::model::library::{WireDef, WireDefConductor};
        use crate::model::project::CableInstance;

        // Un par trenzado comprado (WC1, Ø 2 mm) con sus dos conductores de X1 a X2.
        let mut data = one_segment_project(1000.0, None);
        data.wire_instances.push(second_wire(&data));
        data.cable_instances.push(CableInstance {
            id: 1,
            short_id: "WC1".into(),
            library_part_id: 300,
        });
        for w in &mut data.wire_instances {
            w.library_part_id = 300;
            w.cable_instance_id = Some(1);
        }
        let conductor = |id| WireDefConductor {
            id,
            label: None,
            gauge: None,
            color: None,
            is_shield: false,
        };
        let library = Library {
            parts: vec![part(300, "wire", 1.0, None)],
            wire_defs: vec![WireDef {
                conductors: vec![conductor(1), conductor(2)],
                ..wire_def(300, 2.0, None)
            }],
            ..Library::default()
        };

        // Un solo elemento del mazo, con el diámetro del cable entero.
        let d = bundle_diameter_mm(&data, &library, 1);
        assert!((d - 2.0).abs() < 1e-9, "got {d}");
        // Va solo en el tramo: no se trenza con nada (1000 mm + 10%).
        let cuts = cut_list(&data, &library);
        assert!(
            cuts.iter().all(|c| (c.cut_length_mm - 1100.0).abs() < 1e-6),
            "{cuts:?}"
        );
        // Se compra una vez: 1,1 m, no 2,2.
        let metres = |data: &ProjectData| {
            bill_of_materials(data, &library)
                .into_iter()
                .find(|r| r.library_part_id == 300)
                .unwrap()
                .quantity_needed
        };
        assert!((metres(&data) - 1.1).abs() < 1e-9);
        // Si un conductor tiene que llegar más lejos, el cable se corta para ese.
        data.wire_instances[1].manual_length_mm = Some(1500.0);
        let cable = cable_cut_list(&data, &cut_list(&data, &library));
        assert_eq!(cable[0].cut_length_mm, 1500.0);
        assert!((metres(&data) - 1.5).abs() < 1e-9);
    }
}
