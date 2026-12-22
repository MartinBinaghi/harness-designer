//! Chequeos automáticos (DRC) sobre un proyecto. Ver ../../../CLAUDE.md sección 12.

mod connectors;
mod coverings;
mod electrical;
mod loops;
mod names;
mod parts;
mod splices;
#[cfg(test)]
mod test_fixtures;
mod wires;

use connectors::{
    check_adhesive_heatshrink_connector_without_back_diameter, check_gauge_within_contact_range,
    check_main_connector, check_pending_connectors, check_unused_cavities_without_seal_plug,
    check_used_cavities_without_contact,
};
use coverings::{
    check_boot_assigned_does_not_fit, check_breakout_boot, check_covering_fit,
    check_t_mold_assigned_does_not_fit,
};
use electrical::{
    check_contact_current, check_missing_electrical_data, check_pin_currents,
    check_splice_currents, check_unloaded_power_wires, check_voltage_drop, check_wire_current,
    check_wire_temperature,
};
use loops::check_topology_has_no_loops;
use names::{
    check_missing_signal_types, check_mistyped_names, check_repeated_names,
    check_wires_without_name,
};
use parts::check_parts_in_library;
use splices::{
    check_gauge_within_splice_range, check_placement_on_segment, check_splices_within_capacity,
};
use wires::{
    check_bought_cables, check_cut_margin_below_twist_minimum, check_same_net_different_function,
    check_wires_have_valid_endpoints, check_zero_cut_length,
};

use crate::model::library::Library;
use crate::model::project::ProjectData;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Mismo shape que `Selection` en el frontend (src/model/project.ts): clickear un hallazgo
/// selecciona el elemento al que se refiere, igual que clickear su fila en
/// cualquier otra pantalla (plan sección 7.3, "click lleva al elemento").
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum FindingTarget {
    Node { id: i64 },
    Segment { id: i64 },
    Connector { id: i64 },
    Ground { id: i64 },
    Splice { id: i64 },
    Wire { id: i64 },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Finding {
    pub severity: String, // "error" | "warning"
    pub message: String,
    pub target: Option<FindingTarget>,
    /// De qué verificación sale ("Pending connectors"…): la pestaña Checks los
    /// agrupa, para que lo importante no se pierda entre 30 avisos iguales.
    #[serde(default)]
    pub group: String,
    /// Si se aceptó en este arnés, la nota de por qué (`ProjectData::accepted_findings`):
    /// sigue a la vista, pero no cuenta como error ni advertencia.
    #[serde(default)]
    pub accepted: Option<String>,
    /// Si se puede aceptar: todos menos los que impiden guardar (`BROKEN_REFERENCES`).
    #[serde(default)]
    pub acceptable: bool,
    /// El tipo de señal que se le sugiere al cable de `target` ("Missing signal
    /// type"): la pestaña Checks lo aplica con un botón.
    #[serde(default)]
    pub suggested_signal_type_id: Option<i64>,
}

/// Grupo de los errores que impiden guardar: esos no se pueden aceptar.
pub const BROKEN_REFERENCES: &str = "Broken references";

impl Finding {
    /// Encadenable: `error(msg).at(FindingTarget::Connector { id })`.
    fn at(mut self, target: FindingTarget) -> Self {
        self.target = Some(target);
        self
    }
}

fn error(message: impl Into<String>) -> Finding {
    Finding {
        severity: "error".into(),
        message: message.into(),
        target: None,
        group: String::new(),
        accepted: None,
        acceptable: false,
        suggested_signal_type_id: None,
    }
}

fn warning(message: impl Into<String>) -> Finding {
    Finding {
        severity: "warning".into(),
        message: message.into(),
        target: None,
        group: String::new(),
        accepted: None,
        acceptable: false,
        suggested_signal_type_id: None,
    }
}

/// Checks de un proyecto sin nada oculto (los tests).
#[cfg(test)]
pub fn run_checks(data: &ProjectData, library: &Library) -> Vec<Finding> {
    run_checks_as_built(data, data, library)
}

/// Checks del arnés como se arma (`built`, sin lo oculto: ver
/// `model/project/built.rs`). Las referencias colgadas se buscan en el proyecto
/// entero (`full`), que es el que se guarda: una en algo oculto igual impide guardar.
pub fn run_checks_as_built(
    full: &ProjectData,
    built: &ProjectData,
    library: &Library,
) -> Vec<Finding> {
    use crate::model::project::DanglingItem;
    // Los extremos de cable rotos ya los informa check_wires_have_valid_endpoints.
    let broken: Vec<Finding> = crate::model::project::dangling_references(full)
        .into_iter()
        .filter(|d| !matches!(d.item, DanglingItem::Wire(_)))
        .map(|d| {
            let finding = error(format!(
                "{}: the project can't be saved until it's fixed",
                d.message
            ));
            match d.item {
                DanglingItem::Node(id) => finding.at(FindingTarget::Node { id }),
                DanglingItem::Segment(id) => finding.at(FindingTarget::Segment { id }),
                DanglingItem::Connector(id) => finding.at(FindingTarget::Connector { id }),
                DanglingItem::Ground(id) => finding.at(FindingTarget::Ground { id }),
                DanglingItem::Splice(id) => finding.at(FindingTarget::Splice { id }),
                _ => finding,
            }
        })
        .collect();
    let data = built;
    let groups: Vec<(&str, Vec<Finding>)> = vec![
        (BROKEN_REFERENCES, broken),
        (
            "Parts not in the library",
            check_parts_in_library(data, library),
        ),
        ("Topology loops", check_topology_has_no_loops(data)),
        ("Wire ends", check_wires_have_valid_endpoints(data)),
        ("Bought cables", check_bought_cables(data, library)),
        (
            "Splice capacity",
            check_splices_within_capacity(data, library),
        ),
        (
            "Splice gauge range",
            check_gauge_within_splice_range(data, library),
        ),
        ("Placement on a segment", check_placement_on_segment(data)),
        ("Main connector", check_main_connector(data)),
        ("Pending connectors", check_pending_connectors(data)),
        ("Repeated names", check_repeated_names(data)),
        (
            "Unused cavities without seal plug",
            check_unused_cavities_without_seal_plug(data, library),
        ),
        (
            "Wired cavities without contact",
            check_used_cavities_without_contact(data, library),
        ),
        (
            "Same net, different names",
            check_same_net_different_function(data),
        ),
        ("Name looks mistyped", check_mistyped_names(data)),
        ("Wires without a name", check_wires_without_name(data)),
        (
            "Missing signal type",
            check_missing_signal_types(data, library),
        ),
        ("Zero cut length", check_zero_cut_length(data, library)),
        (
            "Cut margin below twist minimum",
            check_cut_margin_below_twist_minimum(data, library),
        ),
        ("Heat-shrink fit", check_covering_fit(data, library)),
        (
            "Back diameter missing",
            check_adhesive_heatshrink_connector_without_back_diameter(data, library),
        ),
        ("Boot fit", check_boot_assigned_does_not_fit(data, library)),
        (
            "T-mold fit",
            check_t_mold_assigned_does_not_fit(data, library),
        ),
        ("Breakout boot", check_breakout_boot(data, library)),
        (
            "Wire gauge vs contact",
            check_gauge_within_contact_range(data, library),
        ),
        ("Wire current", check_wire_current(data, library)),
        ("Contact current", check_contact_current(data, library)),
        ("Voltage drop", check_voltage_drop(data, library)),
        ("Currents at splices", check_splice_currents(data, library)),
        ("Currents at shared pins", check_pin_currents(data, library)),
        ("Wire temperature", check_wire_temperature(data, library)),
        (
            "Power wires without load",
            check_unloaded_power_wires(data, library),
        ),
        (
            "Electrical data missing",
            check_missing_electrical_data(data, library),
        ),
    ];
    // Los aceptados en el arnés llevan su nota (salvo los que impiden guardar).
    let accepted: HashMap<&str, &str> = data
        .accepted_findings
        .iter()
        .map(|a| (a.message.as_str(), a.note.as_str()))
        .collect();
    groups
        .into_iter()
        .flat_map(|(group, list)| {
            let accepted = &accepted;
            let acceptable = group != BROKEN_REFERENCES;
            list.into_iter().map(move |f| Finding {
                group: group.to_string(),
                accepted: acceptable
                    .then(|| accepted.get(f.message.as_str()).map(|n| n.to_string()))
                    .flatten(),
                acceptable,
                ..f
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    use crate::checks::test_fixtures::*;

    #[test]
    fn run_checks_combines_every_check() {
        let data = empty_project();
        let library = empty_library();
        assert!(run_checks(&data, &library).is_empty());
    }

    #[test]
    fn an_accepted_finding_keeps_its_note_until_its_text_changes() {
        let mut data = segment_with_one_wire();
        data.connector_instances[0].status = "pending".into();
        let library = empty_library();
        let pending = |data: &ProjectData| {
            run_checks(data, &library)
                .into_iter()
                .find(|f| f.group == "Pending connectors")
                .unwrap()
        };
        let finding = pending(&data);
        assert_eq!(finding.accepted, None);
        data.accepted_findings
            .push(crate::model::project::AcceptedFinding {
                message: finding.message.clone(),
                note: "pinout comes later".into(),
            });
        assert_eq!(
            pending(&data).accepted.as_deref(),
            Some("pinout comes later")
        );
        // Otro texto (el conector cambió de nombre): vuelve a contar.
        data.connector_instances[0].name = "Other".into();
        assert_eq!(pending(&data).accepted, None);
    }

    #[test]
    fn a_broken_reference_cant_be_accepted() {
        let mut data = segment_with_one_wire();
        data.connector_instances[0].node_id = 999;
        let library = empty_library();
        let broken = run_checks(&data, &library)
            .into_iter()
            .find(|f| f.group == BROKEN_REFERENCES)
            .unwrap();
        data.accepted_findings
            .push(crate::model::project::AcceptedFinding {
                message: broken.message.clone(),
                note: "no".into(),
            });
        assert!(run_checks(&data, &library)
            .iter()
            .filter(|f| f.group == BROKEN_REFERENCES)
            .all(|f| f.accepted.is_none() && !f.acceptable));
    }
}
