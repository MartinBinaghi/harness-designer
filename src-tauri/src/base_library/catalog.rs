//! Los datos de la biblioteca base: familias, carcasas, cables y termos, tal cual el catálogo.

pub(super) struct Family {
    pub(super) manufacturer: &'static str,
    pub(super) series: &'static str,
    pub(super) contact_size: &'static str,
    pub(super) suggested_termination: Option<&'static str>,
    /// (vías, carcasa con pines = macho, carcasa con sockets = hembra)
    pub(super) members: &'static [(usize, &'static str, &'static str)],
    pub(super) male_kind: &'static str,
    pub(super) female_kind: &'static str,
    /// Contacto de la familia (pin y socket) y tapón; un solo contacto por familia (plan 4.1).
    pub(super) contacts: Option<FamilyContacts>,
    pub(super) seal_plug: Option<&'static str>,
}

pub(super) struct FamilyContacts {
    pub(super) pin: &'static str,
    pub(super) socket: &'static str,
    /// Cómo está hecho ("solid", "stamped"): Deutsch vende los dos con distinto número.
    pub(super) kind: &'static str,
    pub(super) gauge_min: &'static str,
    pub(super) gauge_max: &'static str,
    /// Corriente máxima continua (A), del fabricante.
    pub(super) max_current_a: Option<f64>,
}

pub(super) const FAMILIES: &[Family] = &[
    Family {
        manufacturer: "TE / Deutsch",
        series: "DT",
        contact_size: "16",
        suggested_termination: Some("adhesive_heatshrink"),
        members: &[
            (2, "DT04-2P", "DT06-2S"),
            (3, "DT04-3P", "DT06-3S"),
            (4, "DT04-4P", "DT06-4S"),
            (6, "DT04-6P", "DT06-6S"),
            (8, "DT04-08PA", "DT06-08SA"),
            (12, "DT04-12PA", "DT06-12SA"),
        ],
        male_kind: "receptacle, pin contacts",
        female_kind: "plug, socket contacts",
        contacts: Some(FamilyContacts {
            pin: "0460-202-16141",
            socket: "0462-201-16141",
            kind: "solid",
            gauge_min: "20 AWG",
            gauge_max: "16 AWG",
            max_current_a: Some(13.0),
        }),
        seal_plug: Some("0413-217-1605"),
    },
    Family {
        manufacturer: "TE / Deutsch",
        series: "DTM",
        contact_size: "20",
        suggested_termination: Some("adhesive_heatshrink"),
        members: &[
            (2, "DTM04-2P", "DTM06-2S"),
            (3, "DTM04-3P", "DTM06-3S"),
            (4, "DTM04-4P", "DTM06-4S"),
            (6, "DTM04-6P", "DTM06-6S"),
            (8, "DTM04-08PA", "DTM06-08SA"),
            (12, "DTM04-12PA", "DTM06-12SA"),
        ],
        male_kind: "receptacle, pin contacts",
        female_kind: "plug, socket contacts",
        contacts: Some(FamilyContacts {
            pin: "0460-202-20141",
            socket: "0462-201-20141",
            kind: "solid",
            gauge_min: "24 AWG",
            gauge_max: "20 AWG",
            max_current_a: Some(7.5),
        }),
        seal_plug: Some("0413-204-2005"),
    },
    Family {
        manufacturer: "TE / Deutsch",
        series: "DTP",
        contact_size: "12",
        suggested_termination: Some("adhesive_heatshrink"),
        members: &[(2, "DTP04-2P", "DTP06-2S"), (4, "DTP04-4P", "DTP06-4S")],
        male_kind: "receptacle, pin contacts",
        female_kind: "plug, socket contacts",
        contacts: Some(FamilyContacts {
            pin: "0460-204-12141",
            socket: "0462-203-12141",
            kind: "solid",
            gauge_min: "14 AWG",
            gauge_max: "12 AWG",
            max_current_a: Some(25.0),
        }),
        seal_plug: Some("0413-003-1205"),
    },
    Family {
        manufacturer: "TE",
        series: "Superseal 1.5",
        contact_size: "1.5",
        suggested_termination: None,
        members: &[
            (2, "282104-1", "282080-1"),
            (3, "282105-1", "282087-1"),
            (4, "282106-1", "282088-1"),
            (5, "282107-1", "282089-1"),
            (6, "282108-1", "282090-1"),
        ],
        male_kind: "tab housing",
        female_kind: "receptacle housing",
        // Terminales de 0,35–0,5 mm² (TE); los sellos de cable no están en el modelo.
        contacts: Some(FamilyContacts {
            pin: "282404-1",
            socket: "282403-1",
            kind: "stamped",
            gauge_min: "22 AWG",
            gauge_max: "20 AWG",
            max_current_a: Some(14.0),
        }),
        seal_plug: None,
    },
];

/// Carcasas sueltas, sin contraparte en la base: el AMP Superseal 1.0 hembra
/// que enchufa en el MoTeC PDM30 (A 34 vías, B 26) y la línea M1; el macho va
/// en el dispositivo. (número de parte, vías, uso).
pub(super) const SUPERSEAL_10: &[(&str, usize, &str)] = &[
    ("3-1437290-7", 26, "mates MoTeC PDM30 B / M1 26-pin"),
    ("4-1437290-0", 34, "mates MoTeC PDM30 A / M1 34-pin"),
];

/// Pines hembra (sockets) Superseal 1.0: número de parte y rango de calibre.
/// El de 20 AWG es el de las carcasas; con otro calibre, contacts.rs elige el
/// que corresponde (mismo tamaño y género).
pub(super) const SUPERSEAL_10_SOCKETS: &[(&str, &str, &str)] = &[
    ("3-1447221-4", "20 AWG", "20 AWG"),
    ("3-1447221-5", "22 AWG", "22 AWG"),
    ("3-1447221-3", "18 AWG", "16 AWG"),
];
pub(super) const SUPERSEAL_10_CAVITY_PLUG: &str = "4-1437284-3";

/// Otras carcasas sueltas del lado del arnés (pedidos de Martin, 2026-10-15
/// y 2026-10-21), sin contraparte en la base. Las VAG del arnés son hembra
/// (con terminales hembra; el macho va en la bobina o la sonda). Las que el taller nombra por su planilla (Mini Timer, "ORIGINAL")
/// van con ese nombre hasta tener el número de parte real.
pub(super) struct Housing {
    pub(super) part_number: &'static str,
    pub(super) manufacturer: &'static str,
    pub(super) series: &'static str,
    pub(super) gender: &'static str,
    pub(super) contact_size: &'static str,
    pub(super) shell_size: Option<&'static str>,
    pub(super) suggested_termination: Option<&'static str>,
    pub(super) cavities: &'static [&'static str],
    pub(super) description: &'static str,
    /// Contactos que lleva, si se conocen: el primero es el de la carcasa; los
    /// otros, del mismo tamaño, los toma contacts.rs para los calibres que el
    /// primero no admite. Del género de la carcasa.
    pub(super) contacts: &'static [Contact],
    pub(super) seal_plug: Option<&'static str>,
    /// Sin contactos aparte (bornes a tornillo, ojal): sin contacto ni tapón.
    pub(super) without_contacts: bool,
}

pub(super) struct Contact {
    pub(super) part_number: &'static str,
    pub(super) manufacturer: &'static str,
    pub(super) description: &'static str,
    pub(super) gauge_min: &'static str,
    pub(super) gauge_max: &'static str,
    /// Corriente máxima continua (A), del fabricante; `None` si no se encontró
    /// para estos terminales (el dato de la familia es para el cable más grueso).
    pub(super) max_current_a: Option<f64>,
}

const MIL_20_PIN: &[Contact] = &[Contact {
    part_number: "M39029/4-110",
    manufacturer: "MIL-DTL-26482",
    description: "Size 20 crimp pin contact, 24–20 AWG (MIL-DTL-26482 Series 2)",
    gauge_min: "24 AWG",
    gauge_max: "20 AWG",
    max_current_a: Some(7.5),
}];

const MIL_20_SOCKET: &[Contact] = &[Contact {
    part_number: "M39029/5-115",
    manufacturer: "MIL-DTL-26482",
    description: "Size 20 crimp socket contact, 24–20 AWG (MIL-DTL-26482 Series 2)",
    gauge_min: "24 AWG",
    gauge_max: "20 AWG",
    max_current_a: Some(7.5),
}];

/// Socket 22D de Deutsch Autosport (AS): número de las listas del kit
/// AS614-35SN (ProWire, Race Beat), sin hoja de Deutsch a la vista. Rango de
/// cable y corriente: los del contacto 22D de MIL-DTL-38999, la misma familia.
const AS_22D_SOCKET: &[Contact] = &[Contact {
    part_number: "38943-22",
    manufacturer: "TE / Deutsch",
    description: "Deutsch Autosport (AS) size 22D crimp socket contact, 28–22 AWG",
    gauge_min: "28 AWG",
    gauge_max: "22 AWG",
    max_current_a: Some(5.0),
}];

/// Terminales hembra sellados de GT 150 (catálogo Delphi "GT Series", pág. 1.6).
/// Los sellos de cable (blanco 1,20–1,90 mm, azul 1,86–2,40 mm) no están en el modelo.
const GT150_SEALED_SOCKETS: &[Contact] = &[
    Contact {
        part_number: "12191818",
        manufacturer: "Aptiv / Delphi",
        description: "GT 150 sealed female terminal, 0.35–0.5 mm²",
        gauge_min: "0.35 mm²",
        gauge_max: "0.5 mm²",
        max_current_a: Some(15.0),
    },
    Contact {
        part_number: "12191819",
        manufacturer: "Aptiv / Delphi",
        description: "GT 150 sealed female terminal, 0.75–1.0 mm²",
        gauge_min: "0.75 mm²",
        gauge_max: "1.0 mm²",
        max_current_a: Some(15.0),
    },
];

/// Junior Power Timer 2.8 hembra con sello de cable (catálogo TE 889759-3):
/// el terminal de las fichas que el taller llama "Mini Timer" (EV1) y de la
/// bobina VAG.
///
/// Corriente (especificación TE 108-18013 rev. F, curvas 7 y 10, contacto
/// estañado dentro de la carcasa con todos cargados): con 0,5 mm² y 70 °C de
/// ambiente (el del arnés por defecto), 7,0–7,6 A según la aleación; se toma la
/// menor. Los 30 A "típicos" de la página de TE son con 2,5 mm² al aire. Las
/// curvas empiezan en 0,5 mm²: el de 0,22–0,5 mm² queda sin dato.
const JPT_SEALED_SOCKETS: &[Contact] = &[
    Contact {
        part_number: "929931-1",
        manufacturer: "TE",
        description: "Junior Power Timer 2.8 receptacle contact, single wire seal, 0.22–0.5 mm²",
        gauge_min: "0.22 mm²",
        gauge_max: "0.5 mm²",
        max_current_a: None,
    },
    Contact {
        part_number: "929930-1",
        manufacturer: "TE",
        description: "Junior Power Timer 2.8 receptacle contact, single wire seal, 0.5–1.0 mm²",
        gauge_min: "0.5 mm²",
        gauge_max: "1.0 mm²",
        max_current_a: Some(7.0),
    },
];

/// MCP 1.5K hembra con sello de cable, para pin de 0,6 mm (catálogo TE 1307998-2).
const MCP_15K_SEALED_SOCKETS: &[Contact] = &[
    Contact {
        part_number: "1241379-1",
        manufacturer: "TE",
        description: "MCP 1.5K receptacle contact, single wire seal, 0.20–0.35 mm²",
        gauge_min: "0.2 mm²",
        gauge_max: "0.35 mm²",
        max_current_a: None,
    },
    Contact {
        part_number: "1241381-1",
        manufacturer: "TE",
        description: "MCP 1.5K receptacle contact, single wire seal, 0.5–1.0 mm²",
        gauge_min: "0.5 mm²",
        gauge_max: "1.0 mm²",
        max_current_a: None,
    },
];

/// BDK 2.8 hembra estañado, con sello de cable (plano Bosch A 928 000 453, hoja
/// 18; los sellos 1 928 300 599 azul y 600 blanco no están en el modelo). El
/// plano no da la corriente. Bosch pide el mismo baño que los pines del sensor:
/// si son dorados van los 1 928 498 054 / 055.
const BDK_28_SEALED_SOCKETS: &[Contact] = &[
    Contact {
        part_number: "1 928 498 056",
        manufacturer: "Bosch",
        description: "BDK 2.8 receptacle contact, tin-plated, single wire seal, 0.5–1.0 mm²",
        gauge_min: "0.5 mm²",
        gauge_max: "1.0 mm²",
        max_current_a: None,
    },
    Contact {
        part_number: "1 928 498 057",
        manufacturer: "Bosch",
        description: "BDK 2.8 receptacle contact, tin-plated, single wire seal, 1.5–2.5 mm²",
        gauge_min: "1.5 mm²",
        gauge_max: "2.5 mm²",
        max_current_a: None,
    },
];

/// Vías del inserto 24-61 de MIL-DTL-26482 Serie 2 (mismas letras que el 25-61
/// de MIL-STD-1560, confirmado con fotos del MS3476L24-61P).
const MIL_61: &[&str] = &[
    "A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "R", "S", "T", "U", "V",
    "W", "X", "Y", "Z", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "m", "n", "p", "q",
    "r", "s", "t", "u", "v", "w", "x", "y", "z", "AA", "BB", "CC", "DD", "EE", "FF", "GG", "HH",
    "JJ", "KK", "LL", "MM", "NN", "PP",
];

/// Vías del inserto 20-41 de MIL-DTL-26482 Serie 2 (leídas de las fotos del
/// MS3476A20-41P; distingue mayúsculas: no hay I, O, Q, l ni o).
const MIL_41: &[&str] = &[
    "A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "R", "S", "T", "U", "V",
    "W", "X", "Y", "Z", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "m", "n", "p", "q",
    "r", "s", "t",
];

/// Vías del inserto 16-26 de MIL-DTL-26482 Serie 2 (las del 16-26 de
/// MIL-STD-1560, confirmado con fotos del receptáculo de Martin).
const MIL_26: &[&str] = &[
    "A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "R", "S", "T", "U", "V",
    "W", "X", "Y", "Z", "a", "b", "c",
];

pub(super) const OTHER_HOUSINGS: &[Housing] = &[
    Housing {
        part_number: "1J0 973 724",
        manufacturer: "VAG",
        series: "VAG",
        gender: "female",
        contact_size: "Mini Timer",
        shell_size: None,
        suggested_termination: None,
        cavities: &["1", "2", "3", "4"],
        description: "VAG 4-way ignition coil connector (Audi/VW coils)",
        contacts: JPT_SEALED_SOCKETS,
        seal_plug: None,
        without_contacts: false,
    },
    Housing {
        part_number: "1J0 973 733",
        manufacturer: "VAG",
        series: "VAG",
        gender: "female",
        contact_size: "Micro Timer",
        shell_size: None,
        suggested_termination: None,
        cavities: &["1", "2", "3", "4", "5", "6"],
        description: "VAG 6-way connector, mates the Bosch LSU 4.2 lambda sensor (the LSU 4.9 takes Bosch 1 928 404 669)",
        contacts: &[],
        seal_plug: None,
        without_contacts: false,
    },
    Housing {
        part_number: "1 928 404 669",
        manufacturer: "Bosch",
        series: "Bosch BAK",
        gender: "female",
        contact_size: "MCP 1.5K",
        shell_size: None,
        suggested_termination: None,
        cavities: &["1", "2", "3", "4", "5", "6"],
        description: "Bosch 6-way BAK connector, code 1: mates the Bosch LSU 4.9 lambda sensor (sensor connector 1 928 404 687)",
        contacts: MCP_15K_SEALED_SOCKETS,
        seal_plug: None,
        without_contacts: false,
    },
    // Foto de Martin (2026-12-08): octogonal con sello naranja; las guías de abajo
    // a 9 mm son del código 1 (en el 2, 1 928 403 968, van a 5): plano Bosch A 928 000 453.
    Housing {
        part_number: "1 928 403 966",
        manufacturer: "Bosch",
        series: "Bosch Kompakt",
        gender: "female",
        contact_size: "BDK 2.8",
        shell_size: None,
        suggested_termination: None,
        cavities: &["1", "2", "3"],
        description: "Bosch Kompakt 1.1a 3-way connector, code 1, black with orange seal",
        contacts: BDK_28_SEALED_SOCKETS,
        seal_plug: Some("1 928 300 601"),
        without_contacts: false,
    },
    Housing {
        part_number: "SMPW-K-F",
        manufacturer: "Omega",
        series: "Mini thermocouple K",
        gender: "female",
        contact_size: "K",
        shell_size: None,
        suggested_termination: None,
        cavities: &["+", "-"],
        description: "Miniature type K thermocouple socket (yellow); the wider blade is negative",
        contacts: &[],
        seal_plug: None,
        without_contacts: true,
    },
    Housing {
        part_number: "MS3476L24-61P",
        manufacturer: "MIL-DTL-26482",
        series: "MIL-DTL-26482 II",
        gender: "male",
        contact_size: "20",
        shell_size: Some("24"),
        suggested_termination: Some("boot"),
        cavities: MIL_61,
        description: "MIL-DTL-26482 Series 2 bayonet plug, shell 24, 61 × size 20 pin contacts",
        contacts: MIL_20_PIN,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    // El "interco" de Martin (2026-11-06): plug negro con dado rojo, sin contactos
    // puestos. Marcado Corsair, J, 2616, c.
    Housing {
        part_number: "MS3476A20-41P",
        manufacturer: "Corsair",
        series: "MIL-DTL-26482 II",
        gender: "male",
        contact_size: "20",
        shell_size: Some("20"),
        suggested_termination: Some("boot"),
        cavities: MIL_41,
        description: "MIL-DTL-26482 Series 2 bayonet plug, shell 20, 41 × size 20 pin contacts",
        contacts: MIL_20_PIN,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    // La hembra del "interco" (2026-12-16), para el arnés de chasis. El número sale
    // de la norma (mismo inserto, sockets, brida cuadrada como la del motor), no de
    // una pieza en la mano: la A es la del macho.
    Housing {
        part_number: "MS3470A20-41S",
        manufacturer: "MIL-DTL-26482",
        series: "MIL-DTL-26482 II",
        gender: "female",
        contact_size: "20",
        shell_size: Some("20"),
        suggested_termination: Some("boot"),
        cavities: MIL_41,
        description: "MIL-DTL-26482 Series 2 bayonet wall-mount receptacle, square flange, shell 20, 41 × size 20 socket contacts (part number to confirm on the part)",
        contacts: MIL_20_SOCKET,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    // Fotos y datos de Martin (2026-11-06): receptáculo de brida cuadrada, sockets,
    // el mismo inserto 24-61. Motor interno; marcado "2607B", "aero jan".
    Housing {
        part_number: "MS3470A24-61S",
        manufacturer: "Aero JAN",
        series: "MIL-DTL-26482 II",
        gender: "female",
        contact_size: "20",
        shell_size: Some("24"),
        suggested_termination: Some("boot"),
        cavities: MIL_61,
        description: "MIL-DTL-26482 Series 2 bayonet wall-mount receptacle, square flange, shell 24, 61 × size 20 socket contacts",
        contacts: MIL_20_SOCKET,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    // Fotos de Martin (2026-12-15) y marcado confirmado por Martin (L y P):
    // receptáculo de brida cuadrada, el de pines. Su ficha, de sockets, no la
    // tiene en la mano: la letra del acabado es la misma por defecto.
    Housing {
        part_number: "MS3470L16-26P",
        manufacturer: "MIL-DTL-26482",
        series: "MIL-DTL-26482 II",
        gender: "male",
        contact_size: "20",
        shell_size: Some("16"),
        suggested_termination: Some("boot"),
        cavities: MIL_26,
        description: "MIL-DTL-26482 Series 2 bayonet wall-mount receptacle, square flange, shell 16, 26 × size 20 pin contacts",
        contacts: MIL_20_PIN,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    Housing {
        part_number: "MS3476L16-26S",
        manufacturer: "MIL-DTL-26482",
        series: "MIL-DTL-26482 II",
        gender: "female",
        contact_size: "20",
        shell_size: Some("16"),
        suggested_termination: Some("boot"),
        cavities: MIL_26,
        description: "MIL-DTL-26482 Series 2 bayonet plug, shell 16, 26 × size 20 socket contacts (finish letter to confirm on the part)",
        contacts: MIL_20_SOCKET,
        seal_plug: Some("MS27488-20"),
        without_contacts: false,
    },
    // El conector del MoTeC SDL (manual del SDL, apéndice N, donde figura como
    // "AS6-14-35SN"; el número de Deutsch va sin el primer guion). Inserto 14-35
    // de MIL-STD-1560: 37 vías 22D numeradas 1 a 37. Banda roja = traba N.
    Housing {
        part_number: "AS614-35SN",
        manufacturer: "TE / Deutsch",
        series: "AS",
        gender: "female",
        contact_size: "22D",
        shell_size: Some("14"),
        suggested_termination: Some("boot"),
        cavities: &[
            "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16",
            "17", "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30",
            "31", "32", "33", "34", "35", "36", "37",
        ],
        description: "Deutsch Autosport AS plug, shell 14, insert 14-35, 37 × size 22D socket contacts, N keyway (red band); mates the MoTeC SDL (MoTeC writes it AS6-14-35SN)",
        contacts: AS_22D_SOCKET,
        seal_plug: Some("600300-22"),
        without_contacts: false,
    },
    // Foto de Martin (2026-11-06): marca Delphi, sello azul y traba lila; 13519047
    // es la GT 150 sellada 3 vías hembra del catálogo, sin codificado USCAR.
    Housing {
        part_number: "13519047",
        manufacturer: "Aptiv / Delphi",
        series: "GT 150",
        gender: "female",
        contact_size: "GT 150",
        shell_size: None,
        suggested_termination: None,
        cavities: &["A", "B", "C"],
        description: "GT 150 sealed 3-way female connector assembly (part number to confirm on the part)",
        contacts: GT150_SEALED_SOCKETS,
        seal_plug: Some("15305171"),
        without_contacts: false,
    },
    Housing {
        part_number: "MINI TYMER 02W-F",
        manufacturer: "—",
        series: "Mini Timer",
        gender: "female",
        contact_size: "Mini Timer",
        shell_size: None,
        suggested_termination: None,
        cavities: &["1", "2"],
        description: "Mini Timer 2-way female (name as in the workshop sheet; real part number to confirm)",
        contacts: JPT_SEALED_SOCKETS,
        seal_plug: None,
        without_contacts: false,
    },
    Housing {
        part_number: "ORIGINAL 03W_F",
        manufacturer: "—",
        series: "Mini Timer",
        gender: "female",
        contact_size: "Mini Timer",
        shell_size: None,
        suggested_termination: None,
        cavities: &["A", "B", "C"],
        description: "3-way female, the sensor's original connector with Mini Timer terminals, A on the left (name as in the workshop sheet; part to confirm)",
        contacts: JPT_SEALED_SOCKETS,
        seal_plug: None,
        without_contacts: false,
    },
    Housing {
        part_number: "RING TERMINAL 16mm2 M6",
        manufacturer: "—",
        series: "Ring terminal",
        gender: "male",
        contact_size: "16 mm²",
        shell_size: Some("M6"),
        suggested_termination: Some("none"),
        cavities: &["1"],
        description: "Ring terminal for 16 mm² wire, 6 mm hole (M6)",
        contacts: &[],
        seal_plug: None,
        without_contacts: true,
    },
];

/// Números que tuvieron antes partes de la base: (actual, anterior). Una
/// biblioteca que tiene la parte con el número viejo ya la tiene: no se le suma
/// repetida y lo nuevo se enlaza a ella. **Al cambiarle el número a una parte de
/// la base, agregar acá el anterior**: si no, a las bibliotecas que ya la
/// recibieron les llega como una parte nueva.
pub(super) const PREVIOUS_NUMBERS: &[(&str, &str)] = &[
    ("RING TERMINAL 16mm2 M6", "OJAL 16mm2 M6"),
    ("M39029/4-110", "M39029/58-360"),
    ("MS3470A24-61S", "MS3470L24-61S"),
];

/// Carcasas sueltas que enchufan entre sí: (macho, hembra).
pub(super) const MATED_HOUSINGS: &[(&str, &str)] = &[
    ("MS3476L24-61P", "MS3470A24-61S"),
    ("MS3476A20-41P", "MS3470A20-41S"),
    ("MS3470L16-26P", "MS3476L16-26S"),
];

/// Conectores del arnés para la ECU Marelli SRG 140/141, de la hoja "SRG14x
/// connectors" y las fotos de Martin (2026-11-06). Van con el nombre de la hoja
/// hasta tener el número de parte. Tres tamaños de vía (el paso se ve en la
/// pieza; sus contactos todavía no se conocen): los que no se listan son "SRG signal".
pub(super) struct SrgLoom {
    pub(super) part_number: &'static str,
    pub(super) description: &'static str,
    pub(super) ways: usize,
    /// (tamaño de contacto, vías de ese tamaño)
    pub(super) sizes: &'static [(&'static str, &'static [usize])],
}

pub(super) const SRG_LOOM: &[SrgLoom] = &[
    SrgLoom {
        part_number: "SRG14x LOOM A",
        description: "Marelli SRG 140/141 ECU loom connector A, 105-way (name as in the pinout sheet; part number to confirm)",
        ways: 105,
        sizes: &[(
            "SRG medium",
            &[
                1, 2, 3, 4, 22, 23, 24, 25, 43, 44, 45, 46, 64, 65, 66, 67, 85, 86, 87, 88,
            ],
        )],
    },
    SrgLoom {
        part_number: "SRG14x LOOM K",
        description: "Marelli SRG 140/141 ECU loom connector K (B), 91-way: pins 1–6 power (name as in the pinout sheet; part number to confirm)",
        ways: 91,
        sizes: &[
            ("SRG power", &[1, 2, 3, 4, 5, 6]),
            ("SRG medium", &[22, 23, 39, 40, 56, 57, 73, 74, 90, 91]),
        ],
    },
];

/// Dispositivos con pinout conocido (pedido de Martin, 2026-12-14): cada uno
/// con sus conectores (la carcasa del lado del arnés, que tiene que estar en la
/// base) y el nombre y la función de cada vía.
pub(super) struct Device {
    pub(super) part_number: &'static str,
    pub(super) manufacturer: &'static str,
    pub(super) description: &'static str,
    pub(super) connectors: &'static [DeviceConnector],
}

pub(super) struct DeviceConnector {
    /// Como lo nombra el fabricante ("A", "B").
    pub(super) label: &'static str,
    /// Número de parte de la carcasa del lado del arnés.
    pub(super) housing: &'static str,
    /// (vía, nombre, función)
    pub(super) pins: &'static [(&'static str, &'static str, &'static str)],
}

/// MoTeC SDL: manual del SDL v1.1 (2008), apéndice M (por número de pin).
const SDL_PINS: &[(&str, &str, &str)] = &[
    ("1", "AV5", "Analog Voltage Input 5"),
    ("2", "AV6", "Analog Voltage Input 6"),
    ("3", "BAT+", "Battery Positive"),
    ("4", "BAT-", "Battery Negative"),
    ("5", "AUX1", "Auxiliary Output 1"),
    ("6", "AUX2", "Auxiliary Output 2"),
    ("7", "AUX3", "Auxiliary Output 3"),
    ("8", "AUX4", "Auxiliary Output 4"),
    ("9", "USB-GND", "USB Ground (Black + Shield)"),
    ("10", "USB-VCC", "USB Power (Red)"),
    ("11", "SW1", "Switch Input 1"),
    ("12", "SW2", "Switch Input 2"),
    ("13", "8V", "Sensor 8V"),
    ("14", "5V", "Sensor 5V"),
    ("15", "AV1", "Analog Voltage Input 1"),
    ("16", "AV2", "Analog Voltage Input 2"),
    ("17", "AV3", "Analog Voltage Input 3"),
    ("18", "AV4", "Analog Voltage Input 4"),
    ("19", "AV7", "Analog Voltage Input 7"),
    ("20", "AV8", "Analog Voltage Input 8"),
    ("21", "AT1", "Analog Temp Input 1"),
    ("22", "AT2", "Analog Temp Input 2"),
    ("23", "SPD1", "Speed Input 1"),
    ("24", "USB-DM", "USB Data Minus (White)"),
    ("25", "USB-DP", "USB Data Plus (Green)"),
    ("26", "SPD2", "Speed Input 2"),
    ("27", "DIG1", "Digital Input 1"),
    ("28", "DIG2", "Digital Input 2"),
    ("29", "LA1-", "Lambda Input Negative"),
    ("30", "LA1+", "Lambda Input Positive"),
    ("31", "AT3", "Analog Temp Input 3"),
    ("32", "AT4", "Analog Temp Input 4"),
    ("33", "TX", "RS232 Output"),
    ("34", "RX", "RS232 Input"),
    ("35", "CAN-LO", "CAN Lo"),
    ("36", "CAN-HI", "CAN Hi"),
    ("37", "0V", "Sensor 0V"),
];

pub(super) const DEVICES: &[Device] = &[Device {
    part_number: "MOTEC-SDL",
    manufacturer: "MoTeC",
    description: "MoTeC SDL dash / logger, one 37-pin connector (pinout from the SDL user manual v1.1, appendix M)",
    connectors: &[DeviceConnector {
        label: "A",
        housing: "AS614-35SN",
        pins: SDL_PINS,
    }],
}];

/// Boots moldeados Raychem del taller (fotos de las bolsas, 2026-11-06). Los
/// CS-2117 son una variante del 202A…-25-0 que no aparece en el catálogo: se
/// usan los datos del 202A…-25-0. Rango del lado cable: página de TE de cada
/// parte; largo: hoja del distribuidor (la del 222A163 no se encontró: 0 hasta
/// medirla). El solape es provisorio (plan 9.2: mayor que el del termo).
pub(super) struct Boot {
    pub(super) part_number: &'static str,
    pub(super) orientation: &'static str,
    pub(super) cable_min_mm: f64,
    pub(super) cable_max_mm: f64,
    pub(super) length_mm: f64,
    pub(super) description: &'static str,
    /// (serie, tamaño de carcasa) de los conectores con los que calza.
    pub(super) fits: &'static [(&'static str, &'static str)],
}

pub(super) const BOOT_OVERLAP_MM: f64 = 40.0;

pub(super) const BOOTS: &[Boot] = &[
    Boot {
        part_number: "202A142-25-CS-2117-0",
        orientation: "straight",
        cable_min_mm: 7.4,
        cable_max_mm: 25.4,
        length_mm: 66.8,
        description: "Raychem straight boot, size 42, fluid-resistant elastomer; connector end Ø 17.8–31.0 mm",
        fits: &[("MIL-DTL-26482 II", "20")],
    },
    // Plano de TE 202K1XX-XX-0 (rev. 18): cable (J) 7,1 recuperado a 31
    // suministrado, conector (H) 18,0 a 31, largo (P) 67. El que pide MoTeC para
    // el conector del SDL; -25 es el elastómero resistente a fluidos, como los A.
    Boot {
        part_number: "202K142-25-0",
        orientation: "straight",
        cable_min_mm: 7.1,
        cable_max_mm: 31.0,
        length_mm: 67.0,
        description: "Raychem straight lipped boot, size 42, fluid-resistant elastomer; connector end Ø 18.0–31.0 mm",
        fits: &[("AS", "14")],
    },
    Boot {
        part_number: "202A163-25-CS-2117-0",
        orientation: "straight",
        cable_min_mm: 9.4,
        cable_max_mm: 27.2,
        length_mm: 99.1,
        description: "Raychem straight boot, size 63, fluid-resistant elastomer; connector end Ø 27.4–42.7 mm",
        fits: &[("MIL-DTL-26482 II", "24")],
    },
    Boot {
        part_number: "222A163-25-0",
        orientation: "right_angle",
        cable_min_mm: 9.4,
        cable_max_mm: 27.4,
        length_mm: 0.0,
        description: "Raychem right-angle boot, size 63, fluid-resistant elastomer (leg length to measure)",
        fits: &[("MIL-DTL-26482 II", "24")],
    },
];

/// Temperatura máxima del M22759/32 (°C).
pub(super) const M22759_32_MAX_C: f64 = 150.0;

/// Cable M22759/32 (Raychem Spec 55, ETFE, 150 °C, cobre estañado), por calibre:
/// diámetro exterior nominal (pulgadas, de la hoja de la norma), corriente de
/// un cable solo al aire (A) y resistencia del conductor a 20 °C (mΩ por metro).
///
/// - Al aire: Raychem, "Wire and Cable" 10-59 (1997), 40 °C de ambiente y 60 °C
///   de aumento; la capacidad en cada tramo se calcula con el mazo y la
///   temperatura del arnés (`calc::capacity`).
/// - Resistencia: FAA AC 43.13-1B, tabla 11-9 (conductor estañado, convertida de
///   Ω cada 1000 ft); el 26 AWG no está en la tabla: la de la hoja de Glenair
///   para M22759/32 (41,3 Ω cada 1000 ft).
pub(super) const M22759_32: &[(u32, f64, f64, f64)] = &[
    (26, 0.032, 5.5, 135.50),
    (24, 0.037, 7.5, 93.18),
    (22, 0.043, 10.0, 53.15),
    (20, 0.050, 13.0, 32.41),
    (18, 0.060, 17.5, 20.44),
    (16, 0.068, 20.0, 15.78),
    (14, 0.085, 28.0, 10.04),
    (12, 0.103, 37.5, 6.63),
];

/// Raychem DR-25 (2:1, sin adhesivo): medida nominal, suministrado mín.,
/// contraído máx. y pared contraída, en pulgadas.
pub(super) const DR_25: &[(&str, f64, f64, f64)] = &[
    ("1/8", 0.125, 0.063, 0.020),
    ("3/16", 0.187, 0.093, 0.020),
    ("1/4", 0.250, 0.125, 0.025),
    ("3/8", 0.375, 0.187, 0.025),
    ("1/2", 0.500, 0.250, 0.030),
    ("3/4", 0.750, 0.375, 0.035),
    ("1", 1.000, 0.500, 0.040),
];

/// Raychem ATUM (3:1, con adhesivo), para la pieza que pasa por detrás del
/// conector: suministrado / contraído en mm (van en el nombre) y pared
/// contraída aproximada (camisa + adhesivo).
pub(super) const ATUM: &[(f64, f64, f64)] = &[
    (6.0, 2.0, 1.0),
    (12.0, 4.0, 1.6),
    (19.0, 6.0, 1.9),
    (24.0, 8.0, 2.2),
    (40.0, 13.0, 2.5),
];
