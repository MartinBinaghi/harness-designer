//! Chequeos de cables: extremos, nets con nombres distintos, margen de corte (plan 12).

use super::{error, warning, Finding, FindingTarget};
use crate::model::library::Library;
use crate::model::project::{ProjectData, WireEnd};
use std::collections::HashSet;

fn end_target_exists(data: &ProjectData, end: &WireEnd) -> bool {
    match end.kind.as_str() {
        "cavity" => end.cavity_assignment_id.is_some_and(|id| {
            data.connector_instances
                .iter()
                .any(|c| c.cavities.iter().any(|cav| cav.id == id))
        }),
        "splice" => end
            .splice_id
            .is_some_and(|id| data.splice_instances.iter().any(|s| s.id == id)),
        "ground" => end
            .ground_point_id
            .is_some_and(|id| data.ground_points.iter().any(|g| g.id == id)),
        "component" => end
            .component_instance_id
            .is_some_and(|id| data.component_instances.iter().any(|c| c.id == id)),
        "loose" => end
            .node_id
            .is_some_and(|id| data.nodes.iter().any(|n| n.id == id)),
        _ => false,
    }
}

pub(super) fn check_wires_have_valid_endpoints(data: &ProjectData) -> Vec<Finding> {
    let mut findings = Vec::new();
    for wire in &data.wire_instances {
        if !end_target_exists(data, &wire.end_a) {
            findings.push(
                error(format!(
                    "Wire {} has no valid starting endpoint",
                    wire.short_id
                ))
                .at(FindingTarget::Wire { id: wire.id }),
            );
        }
        if !end_target_exists(data, &wire.end_b) {
            findings.push(
                error(format!(
                    "Wire {} has no valid ending endpoint",
                    wire.short_id
                ))
                .at(FindingTarget::Wire { id: wire.id }),
            );
        }
    }
    findings
}

pub(super) fn check_same_net_different_function(data: &ProjectData) -> Vec<Finding> {
    // Todas las nets de una pasada; cada una se mira una vez (por su primer cable).
    let nets = crate::topology::all_nets(data);
    let by_id: std::collections::HashMap<i64, &crate::model::project::WireInstance> =
        data.wire_instances.iter().map(|w| (w.id, w)).collect();
    let mut seen = HashSet::new();
    let mut findings = Vec::new();
    for wire in &data.wire_instances {
        let net = &nets[&wire.id];
        if !seen.insert(net[0]) {
            continue;
        }
        let net_wires: Vec<&crate::model::project::WireInstance> =
            net.iter().filter_map(|id| by_id.get(id).copied()).collect();
        let names: HashSet<&str> = net_wires
            .iter()
            .filter_map(|w| w.specific_name.as_deref())
            .collect();
        if names.len() > 1 {
            let short_ids: Vec<&str> = net_wires.iter().map(|w| w.short_id.as_str()).collect();
            findings.push(warning(format!(
                "Wires {} share a net but have different names",
                short_ids.join(", ")
            )));
        }
    }
    findings
}

pub(super) fn check_cut_margin_below_twist_minimum(
    data: &ProjectData,
    library: &Library,
) -> Vec<Finding> {
    crate::calc::cut_list(data, library)
        .into_iter()
        .filter(|cut| cut.margin_pct < cut.twist_min_margin_pct)
        .filter_map(|cut| {
            let wire = data.wire_instances.iter().find(|w| w.id == cut.wire_id)?;
            Some(
                warning(format!(
                    "Wire {} has a {:.1}% cut margin, below the {:.1}% minimum its twist needs",
                    wire.short_id, cut.margin_pct, cut.twist_min_margin_pct
                ))
                .at(FindingTarget::Wire { id: wire.id }),
            )
        })
        .collect()
}

/// Cables comprados: sus conductores llevan el tipo de cable del cable, no son
/// más que los que trae, y el tipo de cable tiene que ser de varios conductores.
pub(super) fn check_bought_cables(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let mut findings = Vec::new();
    for cable in &data.cable_instances {
        let members: Vec<_> = data
            .wire_instances
            .iter()
            .filter(|w| w.cable_instance_id == Some(cable.id))
            .collect();
        let Some(first) = members.first() else {
            continue;
        };
        let at = FindingTarget::Wire { id: first.id };
        for w in members
            .iter()
            .filter(|w| w.library_part_id != cable.library_part_id)
        {
            findings.push(
                error(format!(
                    "{} is a conductor of {} but has another wire type",
                    w.short_id, cable.short_id
                ))
                .at(FindingTarget::Wire { id: w.id }),
            );
        }
        let Some(def) = library
            .wire_defs
            .iter()
            .find(|d| d.part_id == cable.library_part_id)
        else {
            continue;
        };
        if def.conductors.len() < 2 {
            findings.push(
                warning(format!(
                    "{}: its wire type isn't a multi-conductor cable (set its conductors in the library)",
                    cable.short_id
                ))
                .at(at),
            );
        } else if members.len() > def.conductors.len() {
            findings.push(
                error(format!(
                    "{} has {} conductors in use, but its wire type has {}",
                    cable.short_id,
                    members.len(),
                    def.conductors.len()
                ))
                .at(at),
            );
        }
    }
    findings
}

/// Cables que salen con 0 mm de corte sin un largo a mano. En el arnés real
/// miden algo, así que falta un dato: el largo de algún tramo de su recorrido, o
/// (sus dos puntas en el mismo lugar, como un splice en el nodo de su conector:
/// Martin, 2026-11-26, los splices detrás del boot del conector de motor) dónde
/// está su splice o componente sobre el tramo.
pub(super) fn check_zero_cut_length(data: &ProjectData, library: &Library) -> Vec<Finding> {
    crate::calc::cut_list(data, library)
        .into_iter()
        .filter(|c| !c.manual && c.cut_length_mm <= 0.0)
        .filter_map(|c| data.wire_instances.iter().find(|w| w.id == c.wire_id))
        .map(|w| {
            let unmeasured: Vec<String> = crate::topology::wire_route(data, w.id)
                .unwrap_or_default()
                .iter()
                .filter(|leg| {
                    data.segments
                        .iter()
                        .any(|s| s.id == leg.segment_id && s.length_mm <= 0.0)
                })
                .map(|leg| format!("S{}", leg.segment_id))
                .collect();
            let why = if unmeasured.is_empty() {
                "both its ends are at the same place: place its splice or component on the segment at its real distance, or set its cut length by hand".to_string()
            } else {
                format!(
                    "{} {} no length yet",
                    unmeasured.join(", "),
                    if unmeasured.len() == 1 { "has" } else { "have" }
                )
            };
            warning(format!("Wire {} is cut at 0 mm: {why}", w.short_id))
                .at(FindingTarget::Wire { id: w.id })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_wire_to_a_splice_at_its_own_connector_is_cut_at_zero() {
        let mut data = segment_with_one_wire();
        let library = library_with_wire_def(1.2);
        assert!(check_zero_cut_length(&data, &library).is_empty());
        // De X1:1 a un splice en el mismo nodo que X1: 0 mm.
        data.splice_instances = vec![SpliceInstance {
            id: 1,
            short_id: "SP1".into(),
            name: String::new(),
            library_part_id: 1,
            node_id: Some(data.connector_instances[0].node_id),
            segment_id: None,
            offset_from_end_mm: None,
            offset_from_node_id: None,
            hidden: false,
        }];
        data.wire_instances[0].end_b = WireEnd {
            kind: "splice".into(),
            cavity_assignment_id: None,
            splice_id: Some(1),
            ground_point_id: None,
            component_instance_id: None,
            node_id: None,
        };
        let found = check_zero_cut_length(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(found[0]
            .message
            .starts_with("Wire W001 is cut at 0 mm: both its ends are at the same place"));
        // Con un largo a mano, no.
        data.wire_instances[0].manual_length_mm = Some(40.0);
        assert!(check_zero_cut_length(&data, &library).is_empty());
    }

    #[test]
    fn a_wire_on_a_segment_with_no_length_yet_says_which() {
        let mut data = segment_with_one_wire();
        data.segments[0].length_mm = 0.0;
        let found = check_zero_cut_length(&data, &library_with_wire_def(1.2));
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(
            found[0].message,
            "Wire W001 is cut at 0 mm: S1 has no length yet"
        );
    }

    use crate::checks::test_fixtures::*;
    use crate::model::library::{WireDef, WireDefConductor};
    use crate::model::project::{CableInstance, GroundPoint, SpliceInstance, WireInstance};

    #[test]
    fn flags_a_wire_end_pointing_at_nothing() {
        let mut data = empty_project();
        data.wire_instances = vec![WireInstance {
            id: 1,
            short_id: "W001".into(),
            library_part_id: 1,
            color: None,
            signal_type_id: None,
            specific_name: None,
            manual_cut_margin_pct: None,
            manual_length_mm: None,
            label: None,
            cable_instance_id: None,
            load_current_a: None,
            protection_current_a: None,
            end_a: end("cavity", None, None, None, None), // never picked in the UI
            end_b: end("ground", None, None, Some(1), None),
        }];
        data.ground_points = vec![GroundPoint {
            id: 1,
            short_id: "G1".into(),
            name: "Chassis".into(),
            terminal_library_part_id: None,
            node_id: 1,
        }];
        let findings = check_wires_have_valid_endpoints(&data);
        assert_eq!(findings.len(), 1);
        assert!(findings[0].message.contains("starting endpoint"));
    }

    #[test]
    fn flags_same_net_wires_with_different_names() {
        let mut data = empty_project();
        data.splice_instances = vec![SpliceInstance {
            id: 1,
            short_id: "SP1".into(),
            name: String::new(),
            library_part_id: 1,
            node_id: Some(1),
            segment_id: None,
            offset_from_end_mm: None,
            offset_from_node_id: None,
            hidden: false,
        }];
        data.wire_instances = vec![
            WireInstance {
                id: 1,
                short_id: "W001".into(),
                library_part_id: 1,
                color: None,
                signal_type_id: None,
                specific_name: Some("Damper FL".into()),
                manual_cut_margin_pct: None,
                manual_length_mm: None,
                label: None,
                cable_instance_id: None,
                load_current_a: None,
                protection_current_a: None,
                end_a: end("splice", None, Some(1), None, None),
                end_b: end("splice", None, Some(1), None, None),
            },
            WireInstance {
                id: 2,
                short_id: "W002".into(),
                library_part_id: 1,
                color: None,
                signal_type_id: None,
                specific_name: Some("Damper FR".into()),
                manual_cut_margin_pct: None,
                manual_length_mm: None,
                label: None,
                cable_instance_id: None,
                load_current_a: None,
                protection_current_a: None,
                end_a: end("splice", None, Some(1), None, None),
                end_b: end("splice", None, Some(1), None, None),
            },
        ];
        let findings = check_same_net_different_function(&data);
        assert_eq!(findings.len(), 1);
    }

    #[test]
    fn bought_cable_conductors_take_its_type_and_fit_its_conductor_count() {
        let mut data = segment_with_one_wire();
        let mut library = empty_library();
        let conductor = |id| WireDefConductor {
            id,
            label: None,
            gauge: None,
            color: None,
            is_shield: false,
        };
        library.wire_defs.push(WireDef {
            part_id: 200,
            gauge: "24 AWG".into(),
            spec: None,
            color: None,
            outer_diameter_mm: 2.0,
            default_cut_margin_pct: None,
            free_air_current_a: None,
            max_temperature_c: None,
            resistance_mohm_per_m: None,
            conductors: vec![conductor(1), conductor(2)],
        });
        data.cable_instances.push(CableInstance {
            id: 1,
            short_id: "WC1".into(),
            library_part_id: 200,
        });
        let mut second = data.wire_instances[0].clone();
        second.id = 2;
        second.short_id = "W002".into();
        data.wire_instances.push(second);
        for w in &mut data.wire_instances {
            w.cable_instance_id = Some(1);
            w.library_part_id = 200;
        }
        assert!(check_bought_cables(&data, &library).is_empty());

        // Un tercer conductor no entra en un par; uno con otro tipo de cable, tampoco.
        let mut third = data.wire_instances[0].clone();
        third.id = 3;
        third.short_id = "W003".into();
        third.library_part_id = 100;
        data.wire_instances.push(third);
        let messages: Vec<String> = check_bought_cables(&data, &library)
            .into_iter()
            .map(|f| f.message)
            .collect();
        assert!(
            messages
                .iter()
                .any(|m| m.contains("W003 is a conductor of WC1 but has another wire type")),
            "{messages:?}"
        );
        assert!(
            messages
                .iter()
                .any(|m| m.contains("WC1 has 3 conductors in use, but its wire type has 2")),
            "{messages:?}"
        );
    }
}
