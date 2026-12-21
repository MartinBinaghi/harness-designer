//! Datos de prueba compartidos por los tests de los submódulos.

use super::load::wire_end;
use super::*;

pub(crate) fn sample() -> ProjectData {
    ProjectData {
        project: Project {
            name: "Cableado Motor".into(),
            harness_code: "MOT-01".into(),
            client: None,
            revision: Some("A".into()),
            main_connector_instance_id: Some(1),
            markup_pct: 0.0,
            default_cut_margin_pct: 10.0,
            default_twist_pitch_factor: 8.0,
            fill_factor: 0.75,
            labor_hours: 3.5,
            labor_rate_usd: 25.0,
            cost_on_purchased: true,
            spare_pcts: [("contact".to_string(), 10.0)].into(),
            cut_round_mm: Some(5.0),
            schematic_layout: [(
                "c1".to_string(),
                super::SchematicPlace {
                    x: 10.0,
                    y: -20.5,
                    side: Some("R".into()),
                },
            )]
            .into(),
            voltage_drop_limit_v: crate::model::project::DEFAULT_VOLTAGE_DROP_LIMIT_V,
            ambient_temperature_c: crate::model::project::DEFAULT_AMBIENT_TEMPERATURE_C,
        },
        nodes: vec![
            Node {
                id: 1,
                kind: "connector_end".into(),
                termination: None,
                termination_library_part_id: None,
                diagram_x: None,
                diagram_y: None,
                adhesive_heatshrink_length_mm: None,
                termination_segment_ids: vec![],
            },
            Node {
                id: 2,
                kind: "breakout".into(),
                termination: Some("boot_straight".into()),
                termination_library_part_id: Some(40),
                diagram_x: Some(120.5),
                diagram_y: Some(-40.0),
                adhesive_heatshrink_length_mm: None,
                termination_segment_ids: vec![1],
            },
            Node {
                id: 3,
                kind: "connector_end".into(),
                termination: None,
                termination_library_part_id: None,
                diagram_x: None,
                diagram_y: None,
                adhesive_heatshrink_length_mm: None,
                termination_segment_ids: vec![],
            },
        ],
        segments: vec![Segment {
            id: 1,
            node_a_id: 1,
            node_b_id: 2,
            length_mm: 450.0,
            twist_pitch_mm: None,
            covering_library_part_id: None,
            leaves_backward: true,
        }],
        connector_instances: vec![ConnectorInstance {
            id: 1,
            short_id: "X1".into(),
            name: "Damper FL".into(),
            library_part_id: 1,
            device_connector_id: None,
            node_id: 1,
            termination: Some("boot_straight".into()),
            termination_library_part_id: None,
            backshell_library_part_id: None,
            status: "complete".into(),
            is_interconnect: false,
            mates_with: None,
            hidden: false,
            cavities: vec![CavityAssignment {
                id: 1,
                cavity_id: "1".into(),
                external_reference: None,
                is_source: false,
            }],
        }],
        ground_points: vec![GroundPoint {
            id: 1,
            short_id: "G1".into(),
            name: "Masa chasis".into(),
            terminal_library_part_id: None,
            node_id: 3,
        }],
        splice_instances: vec![SpliceInstance {
            id: 1,
            short_id: "SP1".into(),
            name: "Bobinas".into(),
            library_part_id: 20,
            node_id: None,
            segment_id: Some(1),
            offset_from_end_mm: Some(20.0),
            offset_from_node_id: Some(1),
            hidden: false,
        }],
        component_instances: vec![ComponentInstance {
            id: 1,
            short_id: "R1".into(),
            name: "Terminación CAN 100R".into(),
            library_part_id: 30,
            node_id: Some(3),
            segment_id: None,
            offset_from_end_mm: None,
            offset_from_node_id: None,
        }],
        wire_instances: vec![
            WireInstance {
                id: 1,
                short_id: "W001".into(),
                library_part_id: 3,
                color: Some("red".into()),
                signal_type_id: Some(1),
                specific_name: Some("Damper FL".into()),
                manual_cut_margin_pct: None,
                manual_length_mm: None,
                label: None,
                cable_instance_id: Some(1),
                load_current_a: None,
                protection_current_a: None,
                end_a: wire_end("cavity".into(), Some(1), None, None, None, None),
                end_b: wire_end("splice".into(), None, Some(1), None, None, None),
            },
            // Suelto en el nodo 3 (el cable del pedal 2 de Martin).
            WireInstance {
                id: 2,
                short_id: "W002".into(),
                library_part_id: 3,
                color: None,
                signal_type_id: None,
                specific_name: Some("Pedal 2".into()),
                manual_cut_margin_pct: None,
                manual_length_mm: None,
                label: None,
                cable_instance_id: None,
                load_current_a: None,
                protection_current_a: None,
                end_a: wire_end("cavity".into(), Some(1), None, None, None, None),
                end_b: wire_end("loose".into(), None, None, None, None, Some(3)),
            },
        ],
        cable_instances: vec![CableInstance {
            id: 1,
            short_id: "WC1".into(),
            library_part_id: 3,
        }],
        twist_groups: vec![TwistGroup {
            id: 1,
            name: "twist I".into(),
            shielded: true,
            drain: true,
            wire_instance_ids: vec![1],
        }],
        accepted_findings: vec![AcceptedFinding {
            message: "ECU:1: 10.0 A through its contact, but 0462-201-16141 takes 7.5 A".into(),
            note: "crimped anyway, tested".into(),
        }],
    }
}

/// El caso de la wastegate del chasis: X1 ECU (principal) en el nodo 1, breakout 2,
/// X2 PDM en el nodo 3 y X3 WASTEGATE en el 4. WASTEGATE A, B, C (W1–W3) → SP1;
/// SP1 → SP2 (W4); PDM 2, 4, 6 → SP2 (W5–W7). El PDM 8 alimenta ECU 1 y 2 por SP3
/// (W8–W10). SP1 y SP2 en el breakout; SP3 en el nodo del PDM.
pub(crate) fn wastegate_project() -> ProjectData {
    let node = |id: i64, kind: &str| Node {
        id,
        kind: kind.into(),
        termination: None,
        termination_library_part_id: None,
        diagram_x: None,
        diagram_y: None,
        adhesive_heatshrink_length_mm: None,
        termination_segment_ids: vec![],
    };
    let segment = |id: i64, a: i64, b: i64| Segment {
        id,
        node_a_id: a,
        node_b_id: b,
        length_mm: 300.0,
        twist_pitch_mm: None,
        covering_library_part_id: None,
        leaves_backward: false,
    };
    let connector = |id: i64, name: &str, node_id: i64, pins: &[(i64, &str)]| ConnectorInstance {
        id,
        short_id: format!("X{id}"),
        name: name.into(),
        library_part_id: 1,
        device_connector_id: None,
        node_id,
        termination: None,
        termination_library_part_id: None,
        backshell_library_part_id: None,
        status: "complete".into(),
        is_interconnect: false,
        mates_with: None,
        hidden: false,
        cavities: pins
            .iter()
            .map(|&(id, cav)| CavityAssignment {
                id,
                cavity_id: cav.into(),
                external_reference: None,
                is_source: false,
            })
            .collect(),
    };
    let splice = |id: i64, node: i64| SpliceInstance {
        id,
        short_id: format!("SP{id}"),
        name: String::new(),
        library_part_id: 20,
        node_id: Some(node),
        segment_id: None,
        offset_from_end_mm: None,
        offset_from_node_id: None,
        hidden: false,
    };
    let cavity = |id: i64| wire_end("cavity".into(), Some(id), None, None, None, None);
    let at_splice = |id: i64| wire_end("splice".into(), None, Some(id), None, None, None);
    let wire = |id: i64, a: WireEnd, b: WireEnd| WireInstance {
        id,
        short_id: format!("W{id:03}"),
        library_part_id: 3,
        color: None,
        signal_type_id: None,
        specific_name: Some("12V+".into()),
        manual_cut_margin_pct: None,
        manual_length_mm: None,
        label: None,
        cable_instance_id: None,
        load_current_a: None,
        protection_current_a: None,
        end_a: a,
        end_b: b,
    };
    let mut p = ProjectData::empty();
    p.project.main_connector_instance_id = Some(1);
    p.nodes = vec![
        node(1, "connector_end"),
        node(2, "breakout"),
        node(3, "connector_end"),
        node(4, "connector_end"),
    ];
    p.segments = vec![segment(1, 1, 2), segment(2, 2, 3), segment(3, 2, 4)];
    p.connector_instances = vec![
        connector(1, "ECU", 1, &[(11, "1"), (12, "2")]),
        connector(2, "PDM", 3, &[(22, "2"), (24, "4"), (26, "6"), (28, "8")]),
        connector(3, "WASTEGATE", 4, &[(31, "A"), (32, "B"), (33, "C")]),
    ];
    p.splice_instances = vec![splice(1, 2), splice(2, 2), splice(3, 3)];
    p.wire_instances = vec![
        wire(1, cavity(31), at_splice(1)),
        wire(2, cavity(32), at_splice(1)),
        wire(3, cavity(33), at_splice(1)),
        wire(4, at_splice(1), at_splice(2)),
        wire(5, cavity(22), at_splice(2)),
        wire(6, cavity(24), at_splice(2)),
        wire(7, cavity(26), at_splice(2)),
        wire(8, cavity(28), at_splice(3)),
        wire(9, at_splice(3), cavity(11)),
        wire(10, at_splice(3), cavity(12)),
    ];
    p
}
