//! Suma la biblioteca base a la del usuario sin tocar lo que ya cargó, de dos
//! maneras:
//! - el botón "Add standard parts" (`merge_base_library`) suma todo lo de la
//!   base que falte, aunque se haya borrado, y completa datos vacíos de las
//!   partes de la base que ya están;
//! - al abrir el programa (`add_new_base_parts`) se suman solas solo las partes
//!   que esta biblioteca nunca recibió (las nuevas de cada versión), sin
//!   completar nada de lo que ya tiene.
//!
//! Las partes se reconocen por número de parte, o por uno anterior
//! (`PREVIOUS_NUMBERS`). Los dos caminos anotan toda la base como recibida.

use super::build::base_library;
use super::catalog::PREVIOUS_NUMBERS;
use crate::model::library::{
    AccessoryDef, ConnectorDef, ContactDef, CoveringDef, DeviceDef, DeviceDefConnector,
    DeviceDefPin, Library, Part, SealPlugDef, WireDef, WireDefConductor,
};
use std::collections::{BTreeSet, HashMap, HashSet};

/// "Add standard parts": agrega las partes de la base que la biblioteca no
/// tiene, con ids nuevos que no chocan con los existentes, y completa datos
/// vacíos de las que ya tiene. Lo cargado no se pisa, aunque difiera de la base.
pub fn merge_base_library(library: &Library) -> Library {
    merge(library, true).0
}

/// Al abrir el programa: agrega solo las partes de la base que la biblioteca
/// nunca recibió y no tiene. Devuelve también sus números de parte (vacío si no
/// agregó nada).
pub fn add_new_base_parts(library: &Library) -> (Library, Vec<String>) {
    merge(library, false)
}

/// El número de parte y los que tuvo antes.
pub(super) fn known_numbers(part_number: &str) -> impl Iterator<Item = &str> {
    std::iter::once(part_number).chain(
        PREVIOUS_NUMBERS
            .iter()
            .filter(move |(current, _)| *current == part_number)
            .map(|(_, previous)| *previous),
    )
}

/// `everything`: el botón (suma lo que falte aunque se haya recibido, y
/// completa datos); si no, solo lo nunca recibido, sin completar nada.
fn merge(library: &Library, everything: bool) -> (Library, Vec<String>) {
    let base = base_library();
    let mut merged = library.clone();
    let existing: HashMap<&str, i64> = library
        .parts
        .iter()
        .map(|p| (p.part_number.as_str(), p.id))
        .collect();
    let received: HashSet<&str> = library
        .base_parts_received
        .iter()
        .map(String::as_str)
        .collect();
    let mut next_id = library.parts.iter().map(|p| p.id).max().unwrap_or(0) + 1;

    // id en la base -> id final (el existente si ya estaba, o uno nuevo). Una
    // parte recibida que el usuario borró no está: lo que la usaba queda vacío.
    let mut id_map = HashMap::new();
    let mut added = Vec::new();
    let mut added_numbers = Vec::new();
    for part in &base.parts {
        if let Some(id) = known_numbers(&part.part_number).find_map(|n| existing.get(n)) {
            id_map.insert(part.id, *id);
        } else if everything || !known_numbers(&part.part_number).any(|n| received.contains(n)) {
            id_map.insert(part.id, next_id);
            added.push(part.id);
            added_numbers.push(part.part_number.clone());
            merged.parts.push(Part {
                id: next_id,
                ..part.clone()
            });
            next_id += 1;
        }
    }
    let map = |id: Option<i64>| id.and_then(|c| id_map.get(&c).copied());
    for def in base
        .connector_defs
        .clone()
        .into_iter()
        .filter(|d| added.contains(&d.part_id))
    {
        merged.connector_defs.push(ConnectorDef {
            part_id: id_map[&def.part_id],
            counterpart_id: map(def.counterpart_id),
            contact_part_id: map(def.contact_part_id),
            seal_plug_part_id: map(def.seal_plug_part_id),
            ..def
        });
    }
    // Carcasas que ya estaban: la contraparte vacía se enlaza siempre (va en
    // los dos sentidos, y la otra puede ser nueva); con el botón, también el
    // contacto y el tapón vacíos (de una base anterior que no los tenía).
    for def in &base.connector_defs {
        let Some(&id) = id_map
            .get(&def.part_id)
            .filter(|_| !added.contains(&def.part_id))
        else {
            continue;
        };
        let Some(existing) = merged.connector_defs.iter_mut().find(|d| d.part_id == id) else {
            continue;
        };
        if existing.counterpart_id.is_none() {
            existing.counterpart_id = map(def.counterpart_id);
        }
        if everything && existing.contact_part_id.is_none() {
            existing.contact_part_id = map(def.contact_part_id);
        }
        if everything && existing.seal_plug_part_id.is_none() {
            existing.seal_plug_part_id = map(def.seal_plug_part_id);
        }
    }
    // Nombre y datos eléctricos (corriente máxima, resistencia) de partes que ya estaban,
    // cargadas antes de que la base los tuviera: con el botón, se completan si
    // están vacíos.
    if everything {
        for part in &base.parts {
            let id = id_map[&part.id];
            if let Some(existing) = merged.parts.iter_mut().find(|p| p.id == id) {
                existing.name = existing.name.take().or_else(|| part.name.clone());
            }
        }
        for def in &base.contact_defs {
            if let Some(existing) = merged
                .contact_defs
                .iter_mut()
                .find(|d| d.part_id == id_map[&def.part_id])
            {
                existing.max_current_a = existing.max_current_a.or(def.max_current_a);
            }
        }
        for def in &base.wire_defs {
            if let Some(existing) = merged
                .wire_defs
                .iter_mut()
                .find(|d| d.part_id == id_map[&def.part_id])
            {
                existing.free_air_current_a =
                    existing.free_air_current_a.or(def.free_air_current_a);
                existing.max_temperature_c = existing.max_temperature_c.or(def.max_temperature_c);
                existing.resistance_mohm_per_m =
                    existing.resistance_mohm_per_m.or(def.resistance_mohm_per_m);
            }
        }
    }
    let new_id = |part_id: i64| added.contains(&part_id).then(|| id_map[&part_id]);
    for def in &base.contact_defs {
        if let Some(part_id) = new_id(def.part_id) {
            merged.contact_defs.push(ContactDef {
                part_id,
                ..def.clone()
            });
        }
    }
    for def in &base.seal_plug_defs {
        if let Some(part_id) = new_id(def.part_id) {
            merged.seal_plug_defs.push(SealPlugDef {
                part_id,
                ..def.clone()
            });
        }
    }
    for def in &base.covering_defs {
        if let Some(part_id) = new_id(def.part_id) {
            merged.covering_defs.push(CoveringDef {
                part_id,
                ..def.clone()
            });
        }
    }
    for def in &base.accessory_defs {
        if let Some(part_id) = new_id(def.part_id) {
            merged.accessory_defs.push(AccessoryDef {
                part_id,
                ..def.clone()
            });
        }
    }
    // Los ids de conductor son de toda la biblioteca: los nuevos siguen al mayor.
    let mut next_conductor = merged
        .wire_defs
        .iter()
        .flat_map(|d| d.conductors.iter().map(|c| c.id))
        .max()
        .unwrap_or(0)
        + 1;
    for def in base
        .wire_defs
        .into_iter()
        .filter(|d| added.contains(&d.part_id))
    {
        let conductors = def
            .conductors
            .iter()
            .map(|c| {
                next_conductor += 1;
                WireDefConductor {
                    id: next_conductor - 1,
                    ..c.clone()
                }
            })
            .collect();
        merged.wire_defs.push(WireDef {
            part_id: id_map[&def.part_id],
            conductors,
            ..def
        });
    }
    // Dispositivos nuevos. Los ids de sus conectores y vías son de toda la
    // biblioteca: siguen a los mayores. Un conector cuya carcasa la biblioteca
    // no tiene (la borró) queda afuera.
    let max_of = |ids: &mut dyn Iterator<Item = i64>| ids.max().unwrap_or(0) + 1;
    let mut next_connector = max_of(
        &mut merged
            .device_defs
            .iter()
            .flat_map(|d| d.connectors.iter().map(|c| c.id)),
    );
    let mut next_pin = max_of(&mut merged.device_defs.iter().flat_map(|d| {
        d.connectors
            .iter()
            .flat_map(|c| c.pins.iter().map(|p| p.id))
    }));
    for def in &base.device_defs {
        let Some(part_id) = new_id(def.part_id) else {
            continue;
        };
        let connectors = def
            .connectors
            .iter()
            .filter_map(|c| {
                let connector_def_id = *id_map.get(&c.connector_def_id)?;
                next_connector += 1;
                Some(DeviceDefConnector {
                    id: next_connector - 1,
                    connector_def_id,
                    label: c.label.clone(),
                    pins: c
                        .pins
                        .iter()
                        .map(|p| {
                            next_pin += 1;
                            DeviceDefPin {
                                id: next_pin - 1,
                                ..p.clone()
                            }
                        })
                        .collect(),
                })
            })
            .collect();
        merged.device_defs.push(DeviceDef {
            part_id,
            connectors,
        });
    }
    // Toda la base queda anotada como recibida (lo que ya estaba, también).
    let mut all: BTreeSet<String> = merged.base_parts_received.drain(..).collect();
    all.extend(base.parts.iter().map(|p| p.part_number.clone()));
    merged.base_parts_received = all.into_iter().collect();
    (merged, added_numbers)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::base_library::catalog::SUPERSEAL_10_SOCKETS;
    use crate::base_library::test_fixtures::*;

    #[test]
    fn merging_keeps_existing_parts_and_never_duplicates() {
        let mut library = Library::default();
        library.parts.push(Part {
            id: 50,
            part_number: "DTM06-6S".into(),
            name: None,
            manufacturer: Some("my supplier".into()),
            description: None,
            category: "connector".into(),
            purchase_unit: "unit".into(),
            qty_per_pack: 10.0,
            price_usd: Some(3.0),
            price_date: None,
        });

        let once = merge_base_library(&library);
        assert_eq!(once.parts.len(), base_library().parts.len());
        // La parte existente queda como estaba, con su id.
        assert_eq!(
            once.parts
                .iter()
                .filter(|p| p.part_number == "DTM06-6S")
                .count(),
            1
        );
        assert_eq!(
            once.parts.iter().find(|p| p.id == 50).unwrap().price_usd,
            Some(3.0)
        );
        // Se completa su nombre, que estaba vacío.
        assert_eq!(
            once.parts.iter().find(|p| p.id == 50).unwrap().label(),
            "DTM 6-way female"
        );
        // La contraparte nueva apunta al id existente.
        assert_eq!(def_by_pn(&once, "DTM04-6P").counterpart_id, Some(50));
        // El contacto de la carcasa nueva apunta a la parte agregada.
        let pin = once
            .parts
            .iter()
            .find(|p| p.part_number == "0460-202-20141")
            .unwrap()
            .id;
        assert_eq!(def_by_pn(&once, "DTM04-6P").contact_part_id, Some(pin));
        assert_eq!(
            once.contact_defs.len(),
            6 + 2 + SUPERSEAL_10_SOCKETS.len() + housing_contacts().len()
        );
        // Ids únicos.
        let mut ids: Vec<i64> = once.parts.iter().map(|p| p.id).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), once.parts.len());

        let twice = merge_base_library(&once);
        assert_eq!(twice, once);
    }

    #[test]
    fn merging_fills_contact_and_seal_plug_of_housings_from_an_older_base() {
        // Una biblioteca armada con la base vieja: la carcasa está, sin contacto ni tapón.
        let mut old = Library::default();
        let base = base_library();
        let dt = def_by_pn(&base, "DT06-2S").clone();
        old.parts.push(
            base.parts
                .iter()
                .find(|p| p.id == dt.part_id)
                .unwrap()
                .clone(),
        );
        old.connector_defs.push(ConnectorDef {
            contact_part_id: None,
            seal_plug_part_id: None,
            adhesive_heatshrink_length_mm: None,
            counterpart_id: None,
            ..dt
        });

        let merged = merge_base_library(&old);
        let socket = merged
            .parts
            .iter()
            .find(|p| p.part_number == "0462-201-16141")
            .unwrap()
            .id;
        assert_eq!(def_by_pn(&merged, "DT06-2S").contact_part_id, Some(socket));
        assert!(def_by_pn(&merged, "DT06-2S").seal_plug_part_id.is_some());
    }

    #[test]
    fn merging_links_a_new_housing_to_a_counterpart_already_loaded() {
        // La biblioteca de Martin ya tiene el MS3476L24-61P, sin contraparte.
        let base = base_library();
        let plug = def_by_pn(&base, "MS3476L24-61P").clone();
        let mut old = Library::default();
        old.parts.push(
            base.parts
                .iter()
                .find(|p| p.id == plug.part_id)
                .unwrap()
                .clone(),
        );
        old.connector_defs.push(ConnectorDef {
            contact_part_id: None,
            seal_plug_part_id: None,
            counterpart_id: None,
            ..plug
        });

        let merged = merge_base_library(&old);
        let receptacle = def_by_pn(&merged, "MS3470A24-61S");
        assert_eq!(
            def_by_pn(&merged, "MS3476L24-61P").counterpart_id,
            Some(receptacle.part_id)
        );
        assert_eq!(merged.accessory_defs.len(), base.accessory_defs.len());
    }

    #[test]
    fn merging_fills_electrical_data_left_empty_and_keeps_what_was_loaded() {
        // Una biblioteca de antes de la carga eléctrica: el 22 AWG y el socket
        // DTM sin datos; el 20 AWG con una capacidad que puso el usuario.
        let older = merge_base_library(&Library::default());
        let mut library = older.clone();
        let id = |pn: &str| {
            library
                .parts
                .iter()
                .find(|p| p.part_number == pn)
                .unwrap()
                .id
        };
        let (w22, w20, socket) = (id("M22759/32-22"), id("M22759/32-20"), id("0462-201-20141"));
        for d in &mut library.wire_defs {
            d.free_air_current_a = None;
            d.max_temperature_c = None;
            d.resistance_mohm_per_m = None;
            if d.part_id == w20 {
                d.free_air_current_a = Some(12.0);
            }
        }
        for d in &mut library.contact_defs {
            d.max_current_a = None;
        }

        let merged = merge_base_library(&library);
        let wire = |pid: i64| merged.wire_defs.iter().find(|d| d.part_id == pid).unwrap();
        assert_eq!(wire(w22).free_air_current_a, Some(10.0));
        assert_eq!(wire(w22).max_temperature_c, Some(150.0));
        assert_eq!(wire(w22).resistance_mohm_per_m, Some(53.15));
        assert_eq!(
            wire(w20).free_air_current_a,
            Some(12.0),
            "lo cargado por el usuario no se pisa"
        );
        assert_eq!(wire(w20).resistance_mohm_per_m, Some(32.41));
        let contact = merged
            .contact_defs
            .iter()
            .find(|d| d.part_id == socket)
            .unwrap();
        assert_eq!(contact.max_current_a, Some(7.5));
        assert_eq!(
            merged.parts.len(),
            older.parts.len(),
            "no suma partes repetidas"
        );
    }

    #[test]
    fn merged_ethernet_pair_gets_conductor_ids_not_already_used() {
        // Como la biblioteca de Martin: el CAN ya usa los conductores 3 y 4.
        let mut old = Library::default();
        old.parts.push(Part {
            id: 93,
            part_number: "CAN TWISTED PAIR 22 AWG".into(),
            name: None,
            manufacturer: None,
            description: None,
            category: "wire".into(),
            purchase_unit: "meter".into(),
            qty_per_pack: 1.0,
            price_usd: None,
            price_date: None,
        });
        old.wire_defs.push(WireDef {
            part_id: 93,
            gauge: "22 AWG".into(),
            spec: None,
            color: None,
            outer_diameter_mm: 2.2,
            default_cut_margin_pct: None,
            free_air_current_a: None,
            max_temperature_c: None,
            resistance_mohm_per_m: None,
            conductors: [3, 4]
                .map(|id| WireDefConductor {
                    id,
                    label: None,
                    gauge: Some("22 AWG".into()),
                    color: None,
                    is_shield: false,
                })
                .into(),
        });
        let merged = merge_base_library(&old);
        let mut ids: Vec<i64> = merged
            .wire_defs
            .iter()
            .flat_map(|d| d.conductors.iter().map(|c| c.id))
            .collect();
        assert_eq!(ids.len(), 4);
        ids.sort();
        ids.dedup();
        assert_eq!(ids, [3, 4, 5, 6]);
    }

    fn part_id(library: &Library, part_number: &str) -> Option<i64> {
        library
            .parts
            .iter()
            .find(|p| p.part_number == part_number)
            .map(|p| p.id)
    }

    #[test]
    fn opening_adds_only_what_was_never_received_and_marks_the_whole_base() {
        // Biblioteca de antes del formato 6: tiene parte de la base, nada anotado.
        let base = base_library();
        let mut library = merge_base_library(&Library::default());
        library.base_parts_received.clear();
        let gone = part_id(&library, "DT06-2S").unwrap();
        library.parts.retain(|p| p.id != gone);
        library.connector_defs.retain(|d| d.part_id != gone);
        library.connector_defs.iter_mut().for_each(|d| {
            if d.counterpart_id == Some(gone) {
                d.counterpart_id = None;
            }
        });

        // La primera vez se suma lo que falta, y queda toda la base anotada.
        let (first, added) = add_new_base_parts(&library);
        assert_eq!(added, ["DT06-2S"]);
        assert_eq!(first.parts.len(), base.parts.len());
        let mut all: Vec<String> = base.parts.iter().map(|p| p.part_number.clone()).collect();
        all.sort();
        assert_eq!(first.base_parts_received, all);
        // Se enlaza en los dos sentidos con su contraparte, que ya estaba.
        let new = def_by_pn(&first, "DT06-2S");
        assert_eq!(new.counterpart_id, part_id(&first, "DT04-2P"));
        assert_eq!(
            def_by_pn(&first, "DT04-2P").counterpart_id,
            Some(new.part_id)
        );

        // Borrada después de recibirla: no vuelve. El botón sí la trae.
        let mut deleted = first.clone();
        let id = part_id(&deleted, "DT06-2S").unwrap();
        deleted.parts.retain(|p| p.id != id);
        deleted.connector_defs.retain(|d| d.part_id != id);
        let (again, added) = add_new_base_parts(&deleted);
        assert!(added.is_empty());
        assert_eq!(again, deleted);
        assert!(part_id(&merge_base_library(&deleted), "DT06-2S").is_some());
    }

    #[test]
    fn opening_never_fills_data_of_parts_already_there() {
        let mut library = merge_base_library(&Library::default());
        let housing = part_id(&library, "DT06-2S").unwrap();
        let socket = part_id(&library, "0462-201-16141").unwrap();
        let wire = part_id(&library, "M22759/32-22").unwrap();
        for d in &mut library.connector_defs {
            if d.part_id == housing {
                d.contact_part_id = None;
                d.seal_plug_part_id = None;
            }
        }
        for d in &mut library.contact_defs {
            if d.part_id == socket {
                d.max_current_a = None;
            }
        }
        for d in &mut library.wire_defs {
            if d.part_id == wire {
                d.free_air_current_a = None;
            }
        }
        let (opened, added) = add_new_base_parts(&library);
        assert!(added.is_empty());
        assert_eq!(opened, library, "lo dejado vacío a propósito sigue vacío");
        let button = merge_base_library(&library);
        assert_eq!(def_by_pn(&button, "DT06-2S").contact_part_id, Some(socket));
    }

    #[test]
    fn a_part_with_its_previous_number_is_not_added_again() {
        // La otra PC tiene el ojal con el número viejo; el MS3476L24-61P y su
        // contacto, también con el viejo.
        let base = base_library();
        let mut library = merge_base_library(&Library::default());
        library.base_parts_received.clear();
        for (now, before) in [
            ("RING TERMINAL 16mm2 M6", "OJAL 16mm2 M6"),
            ("M39029/4-110", "M39029/58-360"),
        ] {
            let id = part_id(&library, now).unwrap();
            library
                .parts
                .iter_mut()
                .find(|p| p.id == id)
                .unwrap()
                .part_number = before.into();
        }
        // El receptáculo falta: al sumarlo se enlaza al conector que ya estaba.
        let receptacle = part_id(&library, "MS3470A24-61S").unwrap();
        library.parts.retain(|p| p.id != receptacle);
        library.connector_defs.retain(|d| d.part_id != receptacle);
        for d in &mut library.connector_defs {
            if d.counterpart_id == Some(receptacle) {
                d.counterpart_id = None;
            }
        }

        let (opened, added) = add_new_base_parts(&library);
        assert_eq!(added, ["MS3470A24-61S"]);
        assert_eq!(opened.parts.len(), base.parts.len());
        assert!(part_id(&opened, "RING TERMINAL 16mm2 M6").is_none());
        assert_eq!(
            def_by_pn(&opened, "MS3476L24-61P").counterpart_id,
            part_id(&opened, "MS3470A24-61S")
        );
        // El botón tampoco los repite.
        assert_eq!(merge_base_library(&library).parts.len(), base.parts.len());
    }

    #[test]
    fn a_new_housing_whose_contact_was_deleted_stays_without_it() {
        let mut library = merge_base_library(&Library::default());
        for pn in ["DT06-2S", "0462-201-16141"] {
            let id = part_id(&library, pn).unwrap();
            library.parts.retain(|p| p.id != id);
            library.connector_defs.retain(|d| d.part_id != id);
            library.contact_defs.retain(|d| d.part_id != id);
            for d in &mut library.connector_defs {
                if d.counterpart_id == Some(id) {
                    d.counterpart_id = None;
                }
                if d.contact_part_id == Some(id) {
                    d.contact_part_id = None;
                }
            }
        }
        // Como si el DT06-2S fuera nuevo en esta versión: nunca recibido.
        library.base_parts_received.retain(|n| n != "DT06-2S");
        let (opened, added) = add_new_base_parts(&library);
        assert_eq!(added, ["DT06-2S"]);
        assert_eq!(def_by_pn(&opened, "DT06-2S").contact_part_id, None);
        assert!(part_id(&opened, "0462-201-16141").is_none());
    }

    #[test]
    fn a_new_device_gets_ids_after_the_existing_ones_and_points_to_its_housing() {
        // Como la biblioteca de Martin: el PDM30 ya usa los conectores 1 y 2 y
        // tiene vías cargadas; el SDL todavía no llegó.
        let mut library = merge_base_library(&Library::default());
        let sdl = part_id(&library, "MOTEC-SDL").unwrap();
        library.parts.retain(|p| p.id != sdl);
        library.device_defs.clear();
        library.base_parts_received.retain(|n| n != "MOTEC-SDL");
        let housing = part_id(&library, "AS614-35SN").unwrap();
        library.device_defs.push(DeviceDef {
            part_id: housing, // da igual cuál: solo importan sus ids
            connectors: (1..=2)
                .map(|id| DeviceDefConnector {
                    id,
                    label: format!("{id}"),
                    connector_def_id: housing,
                    pins: vec![DeviceDefPin {
                        id: id * 10,
                        cavity_id: "1".into(),
                        name: "OUT1".into(),
                        function: None,
                    }],
                })
                .collect(),
        });

        let (opened, added) = add_new_base_parts(&library);
        assert_eq!(added, ["MOTEC-SDL"]);
        let device = opened
            .device_defs
            .iter()
            .find(|d| Some(d.part_id) == part_id(&opened, "MOTEC-SDL"))
            .unwrap();
        assert_eq!(device.connectors[0].id, 3);
        assert_eq!(device.connectors[0].connector_def_id, housing);
        assert_eq!(device.connectors[0].pins[0].id, 21);
        assert_eq!(device.connectors[0].pins.len(), 37);

        // Si la carcasa se borró, el dispositivo llega sin ese conector.
        let mut no_housing = library.clone();
        no_housing.parts.retain(|p| p.id != housing);
        no_housing.connector_defs.retain(|d| d.part_id != housing);
        no_housing.device_defs.clear();
        let (opened, _) = add_new_base_parts(&no_housing);
        assert!(opened.device_defs[0].connectors.is_empty());
    }

    /// Mantenimiento, no un test: suma a la biblioteca que trae el instalador
    /// (`resources/default-library.db`) lo que se agregó a la base. Correr con
    /// `cargo test update_bundled_library -- --ignored` y copiar el resultado a
    /// `examples/engine-demo-library.db` si se usa para pruebas.
    #[test]
    #[ignore]
    fn update_bundled_library() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/resources/default-library.db");
        let conn = crate::db::open_library(path).unwrap();
        let before = crate::model::library::load(&conn).unwrap();
        drop(conn);
        let merged = merge_base_library(&before);
        let mut conn = crate::db::library_for_saving(path).unwrap();
        crate::model::library::save(&mut conn, &merged).unwrap();
        println!("{} -> {} parts", before.parts.len(), merged.parts.len());
    }
}
