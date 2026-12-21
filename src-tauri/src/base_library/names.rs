//! El nombre de cada parte de la base: es con lo que se la busca y se la elige
//! (Martin, 2026-12-15: acordarse del número de parte era tedioso). El número
//! queda para comprarla. En inglés, como la interfaz.
//!
//! No llevan nombre las partes cuyo "número" ya se lee como uno: los cables
//! ("M22759/32-22"), los termos ("DR-25-3/16"), los dispositivos y las piezas
//! con el nombre de la planilla del taller ("MINI TYMER 02W-F").

use super::merge::known_numbers;

/// (número de parte, nombre)
pub(super) const NAMES: &[(&str, &str)] = &[
    ("DT04-2P", "DT 2-way male"),
    ("DT06-2S", "DT 2-way female"),
    ("DT04-3P", "DT 3-way male"),
    ("DT06-3S", "DT 3-way female"),
    ("DT04-4P", "DT 4-way male"),
    ("DT06-4S", "DT 4-way female"),
    ("DT04-6P", "DT 6-way male"),
    ("DT06-6S", "DT 6-way female"),
    ("DT04-08PA", "DT 8-way male"),
    ("DT06-08SA", "DT 8-way female"),
    ("DT04-12PA", "DT 12-way male"),
    ("DT06-12SA", "DT 12-way female"),
    ("DTM04-2P", "DTM 2-way male"),
    ("DTM06-2S", "DTM 2-way female"),
    ("DTM04-3P", "DTM 3-way male"),
    ("DTM06-3S", "DTM 3-way female"),
    ("DTM04-4P", "DTM 4-way male"),
    ("DTM06-4S", "DTM 4-way female"),
    ("DTM04-6P", "DTM 6-way male"),
    ("DTM06-6S", "DTM 6-way female"),
    ("DTM04-08PA", "DTM 8-way male"),
    ("DTM06-08SA", "DTM 8-way female"),
    ("DTM04-12PA", "DTM 12-way male"),
    ("DTM06-12SA", "DTM 12-way female"),
    ("DTP04-2P", "DTP 2-way male"),
    ("DTP06-2S", "DTP 2-way female"),
    ("DTP04-4P", "DTP 4-way male"),
    ("DTP06-4S", "DTP 4-way female"),
    ("282104-1", "Superseal 1.5 2-way male"),
    ("282080-1", "Superseal 1.5 2-way female"),
    ("282105-1", "Superseal 1.5 3-way male"),
    ("282087-1", "Superseal 1.5 3-way female"),
    ("282106-1", "Superseal 1.5 4-way male"),
    ("282088-1", "Superseal 1.5 4-way female"),
    ("282107-1", "Superseal 1.5 5-way male"),
    ("282089-1", "Superseal 1.5 5-way female"),
    ("282108-1", "Superseal 1.5 6-way male"),
    ("282090-1", "Superseal 1.5 6-way female"),
    ("3-1437290-7", "Superseal 1.0 26-way female"),
    ("4-1437290-0", "Superseal 1.0 34-way female"),
    ("1J0 973 724", "VAG coil 4-way female"),
    ("1J0 973 733", "VAG lambda LSU 4.2 6-way female"),
    ("1 928 404 669", "Bosch lambda LSU 4.9 6-way female"),
    ("1 928 403 966", "Bosch Kompakt 3-way female"),
    ("SMPW-K-F", "Thermocouple type K 2-way female"),
    ("MS3476L24-61P", "MIL-26482 61-way male plug"),
    ("MS3470A24-61S", "MIL-26482 61-way female receptacle"),
    ("MS3476A20-41P", "MIL-26482 41-way male plug"),
    ("MS3470A20-41S", "MIL-26482 41-way female receptacle"),
    ("MS3470L16-26P", "MIL-26482 26-way male receptacle"),
    ("MS3476L16-26S", "MIL-26482 26-way female plug"),
    ("AS614-35SN", "Autosport AS 37-way female (MoTeC SDL)"),
    ("13519047", "GT 150 3-way female"),
    // Contactos: pin = macho, socket = hembra.
    ("0460-202-16141", "DT pin contact"),
    ("0462-201-16141", "DT socket contact"),
    ("0460-202-20141", "DTM pin contact"),
    ("0462-201-20141", "DTM socket contact"),
    ("0460-204-12141", "DTP pin contact"),
    ("0462-203-12141", "DTP socket contact"),
    ("282404-1", "Superseal 1.5 pin contact"),
    ("282403-1", "Superseal 1.5 socket contact"),
    ("3-1447221-4", "Superseal 1.0 socket contact 20 AWG"),
    ("3-1447221-5", "Superseal 1.0 socket contact 22 AWG"),
    ("3-1447221-3", "Superseal 1.0 socket contact 18-16 AWG"),
    ("M39029/4-110", "MIL-26482 size 20 pin contact"),
    ("M39029/5-115", "MIL-26482 size 20 socket contact"),
    ("38943-22", "Autosport AS 22D socket contact"),
    ("929931-1", "Junior Power Timer socket contact 0.22-0.5 mm²"),
    ("929930-1", "Junior Power Timer socket contact 0.5-1.0 mm²"),
    ("1241379-1", "MCP 1.5K socket contact 0.2-0.35 mm²"),
    ("1241381-1", "MCP 1.5K socket contact 0.5-1.0 mm²"),
    ("12191818", "GT 150 socket contact 0.35-0.5 mm²"),
    ("12191819", "GT 150 socket contact 0.75-1.0 mm²"),
    ("1 928 498 056", "BDK 2.8 socket contact 0.5-1.0 mm²"),
    ("1 928 498 057", "BDK 2.8 socket contact 1.5-2.5 mm²"),
    ("0413-217-1605", "DT sealing plug"),
    ("0413-204-2005", "DTM sealing plug"),
    ("0413-003-1205", "DTP sealing plug"),
    ("4-1437284-3", "Superseal 1.0 sealing plug"),
    ("MS27488-20", "MIL-26482 size 20 sealing plug"),
    ("600300-22", "Autosport AS 22D sealing plug"),
    ("15305171", "GT 150 sealing plug"),
    ("1 928 300 601", "Bosch Kompakt sealing plug"),
    ("202A142-25-CS-2117-0", "Raychem straight boot size 42"),
    ("202K142-25-0", "Raychem straight lipped boot size 42"),
    ("202A163-25-CS-2117-0", "Raychem straight boot size 63"),
    ("222A163-25-0", "Raychem 90° boot size 63"),
];

/// El nombre que le da la base a un número de parte (al actual o a uno
/// anterior), si tiene.
pub fn base_name(part_number: &str) -> Option<&'static str> {
    NAMES
        .iter()
        .find(|(current, _)| known_numbers(current).any(|n| n == part_number))
        .map(|(_, name)| *name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::base_library::build::base_library;
    use std::collections::HashSet;

    #[test]
    fn every_name_belongs_to_a_base_part_and_none_repeats() {
        let library = base_library();
        for (number, name) in NAMES {
            let part = library.parts.iter().find(|p| p.part_number == *number);
            assert_eq!(
                part.and_then(|p| p.name.as_deref()),
                Some(*name),
                "{number}"
            );
        }
        let names: HashSet<&str> = NAMES.iter().map(|(_, name)| *name).collect();
        assert_eq!(names.len(), NAMES.len());
    }

    /// Una parte nueva de la base sin nombre solo se encontraría por su número.
    #[test]
    fn base_connectors_contacts_plugs_and_boots_have_a_name() {
        let workshop_names = [
            "MINI TYMER 02W-F",
            "ORIGINAL 03W_F",
            "RING TERMINAL 16mm2 M6",
            "SRG14x LOOM A",
            "SRG14x LOOM K",
        ];
        for part in base_library().parts {
            let named = !matches!(part.category.as_str(), "wire" | "covering" | "device")
                && !workshop_names.contains(&part.part_number.as_str());
            assert_eq!(part.name.is_some(), named, "{}", part.part_number);
        }
    }

    #[test]
    fn a_previous_number_has_the_same_name() {
        assert_eq!(base_name("MS3470L24-61S"), base_name("MS3470A24-61S"));
        assert!(base_name("MS3470L24-61S").is_some());
        assert_eq!(base_name("my own part"), None);
    }
}
