//! Chequeos de la carga eléctrica (ver `calc::electrical`): corriente contra la
//! capacidad del cable y del contacto, caída de tensión contra el límite del
//! arnés, consumos que no cierran en un splice y datos de biblioteca que faltan
//! para poder chequear.
//!
//! Que el consumo pase la capacidad es un error (el cable o el contacto
//! trabajan por encima de lo que aguantan); que la pase la protección es un
//! aviso: la protección no cuida a ese cable, que es lo que el diseño tiene que
//! evitar, pero no quiere decir que se queme en uso normal.

use super::{error, warning, Finding, FindingTarget};
use crate::calc::{electrical_report, BundleAt, CapacityLimit, ElectricalReport, SpliceIssue};
use crate::model::library::Library;
use crate::model::project::{ProjectData, WireInstance};
use std::collections::BTreeMap;
use std::fmt::Write as _;

/// Margen para comparar corrientes y tensiones cargadas con decimales.
const EPS: f64 = 1e-9;

fn wire_label(w: &WireInstance) -> String {
    match w
        .specific_name
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
    {
        Some(name) => format!("{} ({name})", w.short_id),
        None => w.short_id.clone(),
    }
}

fn part_label(library: &Library, part_id: i64) -> String {
    library
        .parts
        .iter()
        .find(|p| p.id == part_id)
        .map_or_else(|| format!("part #{part_id}"), |p| p.label())
}

/// Dónde tiene el cable su capacidad, para los mensajes: "in S3 (21 wires, 4
/// with current) at 70 °C", o "in 40 mm of S1 (…)" si un splice parte el tramo.
fn where_it_runs(data: &ProjectData, e: &crate::calc::WireElectrical) -> String {
    let ambient = data.project.ambient_temperature_c;
    match &e.bundle {
        Some(BundleAt {
            segment_id: Some(segment),
            piece_mm,
            wires,
            loaded,
            ..
        }) => format!(
            "in {}S{segment} ({wires} {}, {loaded} with current) at {ambient:.0} °C",
            piece_mm.map_or(String::new(), |mm| format!("{mm:.0} mm of ")),
            if *wires == 1 { "wire" } else { "wires" }
        ),
        _ => format!("on its own at {ambient:.0} °C"),
    }
}

fn wires_with_report<'a>(
    data: &'a ProjectData,
    report: &'a ElectricalReport,
) -> impl Iterator<Item = (&'a WireInstance, &'a crate::calc::WireElectrical)> {
    data.wire_instances.iter().filter_map(move |w| {
        report
            .wires
            .iter()
            .find(|e| e.wire_id == w.id)
            .map(|e| (w, e))
    })
}

pub(super) fn check_wire_current(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let mut findings = Vec::new();
    for (w, e) in wires_with_report(data, &report) {
        let Some(max) = e.max_current_a else { continue };
        let wire_type = part_label(library, w.library_part_id);
        if let Some(load) = e.load_a.filter(|&a| a > max + EPS) {
            findings.push(
                error(format!(
                    "{} carries {load:.1} A but {wire_type} takes {max:.1} A {}",
                    wire_label(w),
                    where_it_runs(data, e)
                ))
                .at(FindingTarget::Wire { id: w.id }),
            );
        } else if let Some(protection) = e.protection_a.filter(|&a| a > max + EPS) {
            findings.push(
                warning(format!(
                    "{} is fed through a {protection:.1} A protection but {wire_type} takes {max:.1} A {}: the protection doesn't cover this wire",
                    wire_label(w),
                    where_it_runs(data, e)
                ))
                .at(FindingTarget::Wire { id: w.id }),
            );
        }
    }
    findings
}

pub(super) fn check_contact_current(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let mut findings = Vec::new();
    for c in &report.cavities {
        let (Some(max), Some(contact)) = (c.max_current_a, c.contact_part_id) else {
            continue;
        };
        let Some(connector) = data
            .connector_instances
            .iter()
            .find(|x| x.id == c.connector_instance_id)
        else {
            continue;
        };
        let pin = connector
            .cavities
            .iter()
            .find(|cav| cav.id == c.cavity_assignment_id)
            .map_or("?", |cav| cav.cavity_id.as_str());
        let where_ = connector.pin_label(pin);
        let contact = part_label(library, contact);
        let target = FindingTarget::Connector { id: connector.id };
        if let Some(load) = c.load_a.filter(|&a| a > max + EPS) {
            findings.push(
                error(format!(
                    "{where_}: {load:.1} A through its contact, but {contact} takes {max:.1} A"
                ))
                .at(target),
            );
        } else if let Some(protection) = c.protection_a.filter(|&a| a > max + EPS) {
            findings.push(
                warning(format!(
                    "{where_}: fed through a {protection:.1} A protection, but its contact {contact} takes {max:.1} A"
                ))
                .at(target),
            );
        }
    }
    findings
}

pub(super) fn check_voltage_drop(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let limit = data.project.voltage_drop_limit_v;
    wires_with_report(data, &report)
        .filter(|(_, e)| e.ends_at_load)
        .filter_map(|(w, e)| {
            let drop = e.circuit_drop_v.filter(|&v| v > limit + EPS)?;
            Some(
                warning(format!(
                    "{}: {drop:.2} V drop from the source to its end (limit {limit:.2} V)",
                    wire_label(w)
                ))
                .at(FindingTarget::Wire { id: w.id }),
            )
        })
        .collect()
}

pub(super) fn check_splice_currents(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let splice_name = |id: i64| {
        data.splice_instances
            .iter()
            .find(|s| s.id == id)
            .map_or_else(|| format!("SP#{id}"), |s| s.label())
    };
    let wire_name = |id: i64| {
        data.wire_instances
            .iter()
            .find(|w| w.id == id)
            .map_or_else(String::new, |w| w.short_id.clone())
    };
    let wire_list = |ids: &[i64]| {
        ids.iter()
            .map(|&id| wire_name(id))
            .collect::<Vec<_>>()
            .join(", ")
    };
    report
        .splice_issues
        .iter()
        .map(|issue| {
            let (splice_id, text) = match issue {
                SpliceIssue::NoSource { splice_id } => (
                    *splice_id,
                    "it has loads set, but no pin of its circuit is marked as the source, so it can't tell which wires feed it; mark the pin the current comes in through, or a return goes back through (Source, in the Inspector of its wire)".to_string(),
                ),
                SpliceIssue::SeveralWays { splice_id } => (
                    *splice_id,
                    "the current reaches it from more than one side (two source pins, or a loop of wires), so how it splits can't be worked out".to_string(),
                ),
                SpliceIssue::MissingLoads { splice_id, wire_ids } => (
                    *splice_id,
                    format!(
                        "{} {} out of it without a load: set what each one feeds draws (the wire feeding the splice then takes the sum)",
                        wire_list(wire_ids),
                        if wire_ids.len() == 1 { "goes" } else { "go" }
                    ),
                ),
                SpliceIssue::MissingShare { splice_id, wire_ids } => (
                    *splice_id,
                    format!(
                        "fed in parallel by {} with no share of the current, and without their resistance or cut length it can't be split: set the resistance of their wire type, or the load of each",
                        wire_list(wire_ids)
                    ),
                ),
                SpliceIssue::Unbalanced { splice_id, in_a, out_a } => (
                    *splice_id,
                    format!("{in_a:.1} A come in but {out_a:.1} A go out: the currents don't add up"),
                ),
            };
            // " — " y no ":": el nombre de un splice ya lleva "SP: ".
            warning(format!("{} — {text}", splice_name(splice_id)))
                .at(FindingTarget::Splice { id: splice_id })
        })
        .collect()
}

/// Vías con varios cables (un puente en el contacto) a las que la corriente llega
/// por un cable sin consumo: lo que consume el equipo de esa vía no se sabe, así
/// que ese consumo no se deduce y la caída no sigue de largo.
pub(super) fn check_pin_currents(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let wire_name = |id: i64| {
        data.wire_instances
            .iter()
            .find(|w| w.id == id)
            .map_or_else(String::new, |w| w.short_id.clone())
    };
    report
        .pin_issues
        .iter()
        .filter_map(|issue| {
            let connector = data
                .connector_instances
                .iter()
                .find(|c| c.cavities.iter().any(|cav| cav.id == issue.cavity_assignment_id))?;
            let pin = connector
                .cavities
                .iter()
                .find(|cav| cav.id == issue.cavity_assignment_id)
                .map_or("?", |cav| cav.cavity_id.as_str());
            let wires: Vec<String> = issue.wire_ids.iter().map(|&id| wire_name(id)).collect();
            let (verb, it) = if wires.len() == 1 {
                ("brings", "it has")
            } else {
                ("bring", "they have")
            };
            Some(
                warning(format!(
                    "{}: {} {verb} the current into this pin, where it goes on through its other wires, but {it} no load: set it by hand (what this pin's device draws plus what goes on), or the voltage drop stops here",
                    connector.pin_label(pin),
                    wires.join(", ")
                ))
                .at(FindingTarget::Connector { id: connector.id }),
            )
        })
        .collect()
}

/// Tipos de cable con corriente que no aguantan la temperatura del arnés (un
/// error) o a los que les queda menos margen del que cubren las curvas de la
/// FAA (un aviso: no se pueden chequear). Un aviso por tipo de cable.
pub(super) fn check_wire_temperature(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let ambient = data.project.ambient_temperature_c;
    // (tipo de cable, límite) -> (cuántos, el primero)
    let mut by_part: BTreeMap<(i64, bool), (usize, i64)> = BTreeMap::new();
    for (w, e) in wires_with_report(data, &report) {
        let has_current = e.load_a.is_some_and(|a| a > 0.0) || e.protection_a.is_some();
        let too_hot = match e.capacity_limit {
            Some(CapacityLimit::TooHot) => true,
            Some(CapacityLimit::BeyondCurves) => false,
            _ => continue,
        };
        if has_current {
            by_part
                .entry((w.library_part_id, too_hot))
                .or_insert((0, w.id))
                .0 += 1;
        }
    }
    by_part
        .into_iter()
        .map(|((part, too_hot), (count, first))| {
            let max = library
                .wire_defs
                .iter()
                .find(|d| d.part_id == part)
                .and_then(|d| d.max_temperature_c)
                .unwrap_or(f64::NAN);
            let wires = if count == 1 { "1 wire" } else { "wires" };
            let pn = part_label(library, part);
            let finding = if too_hot {
                error(format!(
                    "{pn} takes up to {max:.0} °C and the harness ambient is {ambient:.0} °C: {} with current can't run there (keep them away from the heat, or use a wire rated hotter)",
                    if count == 1 { wires.to_string() } else { format!("{count} {wires}") }
                ))
            } else {
                warning(format!(
                    "{pn} takes up to {max:.0} °C, only {:.0} °C above the harness ambient ({ambient:.0} °C): the derating curves need 30 °C or more, so {} with current can't be checked",
                    max - ambient,
                    if count == 1 { wires.to_string() } else { format!("{count} {wires}") }
                ))
            };
            finding.at(FindingTarget::Wire { id: first })
        })
        .collect()
}

/// Palabras enteras que dicen que un cable es de potencia (alimentación o
/// masa); "12 V" separado también cuenta.
const POWER_WORDS: [&str; 10] = [
    "12V", "14V", "GND", "BAT", "BATT", "POWER", "PWR", "POSITIVO", "MASA", "BATTERY",
];
/// Palabras que dicen que no lo es aunque tenga una de las de arriba: la masa
/// de un sensor ("SIGNAL GND") casi no lleva corriente.
const SIGNAL_WORDS: [&str; 5] = ["SIGNAL", "SIG", "SENSOR", "SENS", "SHIELD"];

/// Si un nombre parece de potencia, por palabras enteras: "SGND" o "BATCH" no.
fn sounds_like_power(text: &str) -> bool {
    let upper = text.to_uppercase();
    let words: Vec<&str> = upper
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .collect();
    let joined = words.windows(2).map(|p| format!("{}{}", p[0], p[1]));
    let mut all = words.iter().map(|w| w.to_string()).chain(joined);
    !words.iter().any(|w| SIGNAL_WORDS.contains(w))
        && all.any(|w| POWER_WORDS.contains(&w.as_str()))
}

/// Cables que parecen de potencia (por su tipo de señal o su nombre) pero no
/// tienen consumo, en un mazo donde otros sí: cuentan como señales para el
/// factor del mazo, y si llevan corriente la capacidad sale optimista (decisión
/// de Martin del 2026-11-19: contarlos como señales, avisando). Un solo aviso.
pub(super) fn check_unloaded_power_wires(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    let looks_like_power = |w: &WireInstance| {
        let signal = w
            .signal_type_id
            .and_then(|id| library.signal_types.iter().find(|s| s.id == id))
            .map(|s| s.name.as_str());
        [signal, w.specific_name.as_deref()]
            .into_iter()
            .flatten()
            .any(sounds_like_power)
    };
    let flagged: Vec<&WireInstance> = wires_with_report(data, &report)
        .filter(|(w, e)| {
            e.load_a.is_none()
                && e.bundle.as_ref().is_some_and(|b| b.loaded > 0)
                && looks_like_power(w)
        })
        .map(|(w, _)| w)
        .collect();
    let Some(first) = flagged.first() else {
        return Vec::new();
    };
    let mut listed = flagged
        .iter()
        .take(8)
        .map(|w| w.short_id.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    if flagged.len() > 8 {
        let _ = write!(listed, " and {} more", flagged.len() - 8);
    }
    vec![warning(format!(
        "{} {} like power but {} no load, so {} as signals in {} bundle: {listed} (set their load, or leave it if they carry almost nothing)",
        flagged.len(),
        if flagged.len() == 1 { "wire looks" } else { "wires look" },
        if flagged.len() == 1 { "has" } else { "have" },
        if flagged.len() == 1 { "it counts" } else { "they count" },
        if flagged.len() == 1 { "its" } else { "their" },
    ))
    .at(FindingTarget::Wire { id: first.id })]
}

/// Partes de la biblioteca sin el dato que hace falta para chequear un cable o
/// contacto que tiene corriente: un aviso por parte, apuntando al primer cable
/// o conector afectado (sin esto, el chequeo pasaría callado).
pub(super) fn check_missing_electrical_data(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let report = electrical_report(data, library);
    // parte -> (qué falta, cuántos, el primero)
    let mut missing: BTreeMap<(i64, &str), (usize, FindingTarget)> = BTreeMap::new();
    let mut note = |part: i64, what: &'static str, target: FindingTarget| {
        missing.entry((part, what)).or_insert((0, target)).0 += 1;
    };
    for (w, e) in wires_with_report(data, &report) {
        let load = e.load_a.filter(|&a| a > 0.0);
        let has_current = load.is_some() || e.protection_a.is_some();
        if has_current && e.capacity_limit == Some(CapacityLimit::NoLibraryData) {
            note(
                w.library_part_id,
                "free-air current or max. temperature",
                FindingTarget::Wire { id: w.id },
            );
        }
        if load.is_some() && e.resistance_mohm_per_m.is_none() {
            note(
                w.library_part_id,
                "resistance",
                FindingTarget::Wire { id: w.id },
            );
        }
    }
    for c in &report.cavities {
        if let (Some(contact), None) = (c.contact_part_id, c.max_current_a) {
            note(
                contact,
                "max current",
                FindingTarget::Connector {
                    id: c.connector_instance_id,
                },
            );
        }
    }
    missing
        .into_iter()
        .map(|((part, what), (count, target))| {
            let things = if matches!(target, FindingTarget::Connector { .. }) {
                if count == 1 {
                    "pin"
                } else {
                    "pins"
                }
            } else if count == 1 {
                "wire"
            } else {
                "wires"
            };
            warning(format!(
                "{} has no {what} in the library: {count} {things} with current can't be checked",
                part_label(library, part)
            ))
            .at(target)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::checks::test_fixtures::*;
    use crate::model::library::ContactDef;

    /// X1:1 (la fuente) -W1 (1 m)- SP1 -W2 (4 m)- X2:1, con SP1 en el nodo de X2:
    /// W1 va por el único tramo y W2 toma ese mazo (no tiene tramos). 22 AWG,
    /// 53,15 mΩ/m; largos a mano. Al aire 5 A con 60 °C de margen (130 °C de
    /// máxima y el ambiente por defecto, 70 °C): solo en su tramo, 5 A.
    fn setup() -> (ProjectData, Library) {
        let mut data = segment_with_one_wire();
        data.connector_instances[0].cavities[0].is_source = true;
        data.splice_instances
            .push(crate::model::project::SpliceInstance {
                id: 1,
                short_id: "SP1".into(),
                name: String::new(),
                library_part_id: 300,
                node_id: Some(data.connector_instances[1].node_id),
                segment_id: None,
                offset_from_end_mm: None,
                offset_from_node_id: None,
                hidden: false,
            });
        let template = data.wire_instances[0].clone();
        data.wire_instances = vec![
            WireInstance {
                id: 1,
                short_id: "W001".into(),
                specific_name: Some("12V+ coils".into()),
                manual_length_mm: Some(1000.0),
                end_a: end("cavity", Some(1), None, None, None),
                end_b: end("splice", None, Some(1), None, None),
                ..template.clone()
            },
            WireInstance {
                id: 2,
                short_id: "W002".into(),
                specific_name: Some("Coil 1".into()),
                manual_length_mm: Some(4000.0),
                end_a: end("splice", None, Some(1), None, None),
                end_b: end("cavity", Some(2), None, None, None),
                ..template
            },
        ];
        let mut library = library_with_wire_def(1.1);
        library.wire_defs[0].free_air_current_a = Some(5.0);
        library.wire_defs[0].max_temperature_c = Some(130.0);
        library.wire_defs[0].resistance_mohm_per_m = Some(53.15);
        library.parts.push(crate::model::library::Part {
            id: 100,
            part_number: "M22759/32-22".into(),
            name: None,
            manufacturer: None,
            description: None,
            category: "wire".into(),
            purchase_unit: "meter".into(),
            qty_per_pack: 1.0,
            price_usd: None,
            price_date: None,
        });
        (data, library)
    }

    #[test]
    fn a_load_over_the_wire_capacity_is_an_error_a_protection_over_it_a_warning() {
        let (mut data, library) = setup();
        data.wire_instances[1].load_current_a = Some(6.0);
        let found = check_wire_current(&data, &library);
        assert_eq!(found.len(), 2, "{found:?}"); // W2 6 A y W1, que lleva la suma
        assert!(found.iter().all(|f| f.severity == "error"));
        assert!(
            found[1]
                .message
                .contains("W002 (Coil 1) carries 6.0 A but M22759/32-22 takes 5.0 A"),
            "{}",
            found[1].message
        );

        data.wire_instances[1].load_current_a = Some(2.0);
        data.wire_instances[0].protection_current_a = Some(15.0);
        let found = check_wire_current(&data, &library);
        assert_eq!(
            found.len(),
            2,
            "la protección del circuito llega a W2: {found:?}"
        );
        assert!(found.iter().all(|f| f.severity == "warning"));
        assert!(found[0].message.contains("15.0 A protection"));
    }

    #[test]
    fn the_drop_is_checked_at_the_load_against_the_harness_limit() {
        let (mut data, library) = setup();
        // 2 A: W2 2 × 0,05315 × 4 = 0,425 V; W1 0,106 V; en la carga 0,53 V.
        data.wire_instances[1].load_current_a = Some(2.0);
        let found = check_voltage_drop(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(
            found[0].message.starts_with("W002 (Coil 1): 0.53 V drop"),
            "{}",
            found[0].message
        );
        assert_eq!(found[0].target, Some(FindingTarget::Wire { id: 2 }));
        data.project.voltage_drop_limit_v = 0.6;
        assert!(check_voltage_drop(&data, &library).is_empty());
    }

    #[test]
    fn currents_that_dont_add_up_point_at_the_splice() {
        let (mut data, library) = setup();
        data.wire_instances[0].load_current_a = Some(5.0);
        data.wire_instances[1].load_current_a = Some(2.0);
        let found = check_splice_currents(&data, &library);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].target, Some(FindingTarget::Splice { id: 1 }));
        assert_eq!(
            found[0].message,
            "SP1 — 5.0 A come in but 2.0 A go out: the currents don't add up"
        );
        data.splice_instances[0].name = "12V+ INJ".into();
        assert!(check_splice_currents(&data, &library)[0]
            .message
            .starts_with("SP: 12V+ INJ — 5.0 A come in"));
    }

    #[test]
    fn a_splice_without_a_source_and_a_load_left_empty_ask_for_them() {
        let (mut data, library) = setup();
        data.wire_instances[0].load_current_a = Some(2.0);
        let found = check_splice_currents(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(found[0].target, Some(FindingTarget::Splice { id: 1 }));
        assert_eq!(
            found[0].message,
            "SP1 — W002 goes out of it without a load: set what each one feeds draws (the wire feeding the splice then takes the sum)"
        );
        data.connector_instances[0].cavities[0].is_source = false;
        let found = check_splice_currents(&data, &library);
        assert!(
            found[0].message.starts_with(
                "SP1 — it has loads set, but no pin of its circuit is marked as the source"
            ),
            "{}",
            found[0].message
        );
    }

    #[test]
    fn a_pin_the_current_goes_through_asks_for_the_load_of_its_feed() {
        // X1:1 (fuente) -W1- X2:1 -W2- X1:3: X2:1 es un puente en el contacto.
        let (mut data, library) = setup();
        data.wire_instances.truncate(1);
        data.wire_instances[0].end_b = end("cavity", Some(2), None, None, None);
        let mut onward = data.wire_instances[0].clone();
        onward.id = 2;
        onward.short_id = "W002".into();
        onward.end_a = end("cavity", Some(2), None, None, None);
        onward.end_b = end("cavity", Some(3), None, None, None);
        onward.load_current_a = Some(2.0);
        data.wire_instances.push(onward);
        let found = check_pin_currents(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(found[0].target, Some(FindingTarget::Connector { id: 2 }));
        assert!(
            found[0]
                .message
                .starts_with("B:1: W001 brings the current into this pin"),
            "{}",
            found[0].message
        );
        data.wire_instances[0].load_current_a = Some(3.0);
        assert!(check_pin_currents(&data, &library).is_empty());
    }

    #[test]
    fn the_capacity_message_says_where_the_wire_runs() {
        let (mut data, library) = setup();
        data.wire_instances[1].load_current_a = Some(6.0);
        let found = check_wire_current(&data, &library);
        assert!(
            found[1]
                .message
                .ends_with("takes 5.0 A in S1 (1 wire, 1 with current) at 70 °C"),
            "{}",
            found[1].message
        );
    }

    #[test]
    fn an_ambient_at_the_wire_rating_is_an_error_and_near_it_a_warning() {
        let (mut data, library) = setup();
        data.wire_instances[1].load_current_a = Some(2.0);
        data.project.ambient_temperature_c = 130.0;
        let found = check_wire_temperature(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert_eq!(found[0].severity, "error");
        assert!(
            found[0].message.starts_with(
                "M22759/32-22 takes up to 130 °C and the harness ambient is 130 °C: 2 wires"
            ),
            "{}",
            found[0].message
        );
        assert!(
            check_wire_current(&data, &library).is_empty(),
            "sin capacidad no se compara"
        );
        data.project.ambient_temperature_c = 110.0; // 20 °C de margen
        let found = check_wire_temperature(&data, &library);
        assert_eq!(found[0].severity, "warning");
        assert!(
            found[0].message.contains("only 20 °C above"),
            "{}",
            found[0].message
        );
        data.project.ambient_temperature_c = 100.0; // 30 °C: dentro de las curvas
        assert!(check_wire_temperature(&data, &library).is_empty());
    }

    #[test]
    fn power_looking_wires_without_load_next_to_loaded_ones_are_listed() {
        let (mut data, library) = setup();
        // W1 lleva corriente; W2 ("Coil 1") no parece de potencia.
        data.wire_instances[0].load_current_a = Some(2.0);
        data.connector_instances[0].cavities[0].is_source = false;
        assert!(check_unloaded_power_wires(&data, &library).is_empty());
        data.wire_instances[1].specific_name = Some("GND - CHASSIS".into());
        let found = check_unloaded_power_wires(&data, &library);
        assert_eq!(found.len(), 1, "{found:?}");
        assert!(
            found[0]
                .message
                .starts_with("1 wire looks like power but has no load"),
            "{}",
            found[0].message
        );
        assert_eq!(found[0].target, Some(FindingTarget::Wire { id: 2 }));
        // Si nadie del mazo lleva corriente, el factor no cambia: no se avisa.
        data.wire_instances[0].load_current_a = None;
        assert!(check_unloaded_power_wires(&data, &library).is_empty());
    }

    #[test]
    fn power_names_are_whole_words_and_sensor_grounds_are_left_out() {
        // Nombres del externo de Martin.
        for name in [
            "12V+",
            "12v+ COILS",
            "GND - CHASSIS",
            "GND COILS",
            "12 V BAT",
        ] {
            assert!(sounds_like_power(name), "{name}");
        }
        for name in [
            "SIGNAL GND",
            "SGND",
            "BATCH",
            "5V+",
            "0V",
            "LP +",
            "MAP TEMP",
        ] {
            assert!(!sounds_like_power(name), "{name}");
        }
    }

    #[test]
    fn a_contact_over_its_rating_and_missing_data_are_reported() {
        let (mut data, mut library) = setup();
        let connector_part = data.connector_instances[0].library_part_id;
        let contact = 900;
        library.parts.push(crate::model::library::Part {
            id: contact,
            part_number: "0462-201-20141".into(),
            name: None,
            manufacturer: None,
            description: None,
            category: "contact".into(),
            purchase_unit: "unit".into(),
            qty_per_pack: 1.0,
            price_usd: None,
            price_date: None,
        });
        library.contact_defs.push(ContactDef {
            part_id: contact,
            gender: "female".into(),
            contact_size: "20".into(),
            gauge_min: None,
            gauge_max: None,
            max_current_a: Some(7.5),
        });
        library
            .connector_defs
            .push(connector_def_with_contact(connector_part, contact));
        data.wire_instances[1].load_current_a = Some(4.0);
        data.wire_instances[0].protection_current_a = Some(10.0);
        let found = check_contact_current(&data, &library);
        assert_eq!(found.len(), 2, "{found:?}"); // X1:1 y X2:1, protegidos a 10 A
        assert!(
            found[0].message.starts_with(
                "A:1: fed through a 10.0 A protection, but its contact 0462-201-20141 takes 7.5 A"
            ),
            "{}",
            found[0].message
        );
        assert!(found.iter().all(|f| f.severity == "warning"));

        // Sin el dato de la biblioteca, no se chequea, pero se avisa una vez por parte.
        library.contact_defs[0].max_current_a = None;
        library.wire_defs[0].free_air_current_a = None;
        assert!(check_contact_current(&data, &library).is_empty());
        let missing = check_missing_electrical_data(&data, &library);
        assert_eq!(missing.len(), 2, "{missing:?}");
        assert!(missing.iter().any(|f| f
            .message
            .starts_with("0462-201-20141 has no max current in the library: 2 pins")));
    }
}
