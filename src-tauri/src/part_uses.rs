//! Qué partes de la biblioteca usa el arnés, y para qué. El archivo guarda el
//! número interno de cada parte: si la biblioteca abierta no la tiene (se borró, o
//! es otra biblioteca), lo que depende de ella queda sin datos. Acá se listan
//! todas, para avisarlo en Checks (`checks/parts.rs`), no perderlas en la lista de
//! materiales y preguntar antes de borrar una.

use crate::checks::FindingTarget;
use crate::model::library::Library;
use crate::model::project::ProjectData;

/// El tipo de parte que hace falta: una con ese número pero de otro tipo (de otra
/// biblioteca) tampoco sirve.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum PartKind {
    Connector,
    /// Un conector de un dispositivo: su número es el de `DeviceDefConnector`.
    DeviceConnector,
    Wire,
    Splice,
    Component,
    Covering,
    Boot,
    TMold,
}

impl PartKind {
    pub fn noun(self) -> &'static str {
        match self {
            PartKind::Connector => "connector",
            PartKind::DeviceConnector => "device connector",
            PartKind::Wire => "wire type",
            PartKind::Splice => "splice type",
            PartKind::Component => "component type",
            PartKind::Covering => "heat-shrink",
            PartKind::Boot => "boot",
            PartKind::TMold => "T-mold",
        }
    }

    pub fn is_in(self, library: &Library, id: i64) -> bool {
        match self {
            PartKind::Connector => library.connector_defs.iter().any(|d| d.part_id == id),
            PartKind::DeviceConnector => library
                .device_defs
                .iter()
                .any(|d| d.connectors.iter().any(|c| c.id == id)),
            PartKind::Wire => library.wire_defs.iter().any(|d| d.part_id == id),
            PartKind::Splice => library.splice_defs.iter().any(|d| d.part_id == id),
            PartKind::Component => library.component_defs.iter().any(|d| d.part_id == id),
            PartKind::Covering => library.covering_defs.iter().any(|d| d.part_id == id),
            PartKind::Boot => library.accessory_defs.iter().any(|d| d.part_id == id),
            PartKind::TMold => library.t_mold_defs.iter().any(|d| d.part_id == id),
        }
    }
}

/// Un elemento del arnés que usa una parte.
#[derive(Debug, Clone, PartialEq)]
pub struct PartUse {
    pub part_id: i64,
    pub kind: PartKind,
    /// Cómo se reconoce el elemento ("W012", "Motor", "segment S4").
    pub user: String,
    pub target: Option<FindingTarget>,
}

/// Todas las partes que usa el arnés, en el orden de sus tablas.
pub fn part_uses(data: &ProjectData) -> Vec<PartUse> {
    let mut out = Vec::new();
    let mut add = |id: Option<i64>, kind: PartKind, user: String, target: Option<FindingTarget>| {
        if let Some(part_id) = id {
            out.push(PartUse {
                part_id,
                kind,
                user,
                target,
            });
        }
    };
    for c in &data.connector_instances {
        let at = || Some(FindingTarget::Connector { id: c.id });
        let user = || c.label().to_string();
        add(Some(c.library_part_id), PartKind::Connector, user(), at());
        add(
            c.device_connector_id,
            PartKind::DeviceConnector,
            user(),
            at(),
        );
        match c.termination.as_deref() {
            Some("boot_straight" | "boot_90") => {
                add(c.termination_library_part_id, PartKind::Boot, user(), at())
            }
            Some("adhesive_heatshrink") => add(
                c.termination_library_part_id,
                PartKind::Covering,
                user(),
                at(),
            ),
            _ => {}
        }
    }
    for w in &data.wire_instances {
        add(
            Some(w.library_part_id),
            PartKind::Wire,
            w.short_id.clone(),
            Some(FindingTarget::Wire { id: w.id }),
        );
    }
    for c in &data.cable_instances {
        add(
            Some(c.library_part_id),
            PartKind::Wire,
            c.short_id.clone(),
            None,
        );
    }
    for s in &data.splice_instances {
        add(
            Some(s.library_part_id),
            PartKind::Splice,
            s.label(),
            Some(FindingTarget::Splice { id: s.id }),
        );
    }
    for g in &data.ground_points {
        add(
            g.terminal_library_part_id,
            PartKind::Connector,
            g.label().to_string(),
            Some(FindingTarget::Ground { id: g.id }),
        );
    }
    for c in &data.component_instances {
        add(
            Some(c.library_part_id),
            PartKind::Component,
            c.label().to_string(),
            None,
        );
    }
    for s in &data.segments {
        add(
            s.covering_library_part_id,
            PartKind::Covering,
            format!("segment S{}", s.id),
            Some(FindingTarget::Segment { id: s.id }),
        );
    }
    for n in &data.nodes {
        let kind = match n.termination.as_deref() {
            Some("t_mold") => PartKind::TMold,
            Some("boot_straight") => PartKind::Boot,
            Some("adhesive_heatshrink") => PartKind::Covering,
            _ => continue,
        };
        add(
            n.termination_library_part_id,
            kind,
            format!("breakout at node {}", n.id),
            Some(FindingTarget::Node { id: n.id }),
        );
    }
    out
}

/// "W001, W002, W003 and 52 more".
pub fn list_users(users: &[&str]) -> String {
    const SHOWN: usize = 3;
    let shown = users[..users.len().min(SHOWN)].join(", ");
    match users.len().saturating_sub(SHOWN) {
        0 => shown,
        more => format!("{shown} and {more} more"),
    }
}

/// Quiénes usan una parte de la biblioteca, para preguntar antes de borrarla: los
/// elementos del arnés abierto y los conectores de la biblioteca que la llevan de
/// contacto o tapón. Vacío si nadie.
pub fn users_of(data: Option<&ProjectData>, library: &Library, part_id: i64) -> Vec<String> {
    let device_connectors: Vec<i64> = library
        .device_defs
        .iter()
        .filter(|d| d.part_id == part_id)
        .flat_map(|d| d.connectors.iter().map(|c| c.id))
        .collect();
    let uses = data.map(part_uses).unwrap_or_default();
    let mut in_harness: Vec<&str> = uses
        .iter()
        .filter(|u| match u.kind {
            PartKind::DeviceConnector => device_connectors.contains(&u.part_id),
            kind => u.part_id == part_id && kind.is_in(library, part_id),
        })
        .map(|u| u.user.as_str())
        .collect();
    in_harness.dedup();
    let in_library: Vec<String> = library
        .connector_defs
        .iter()
        .filter(|d| d.contact_part_id == Some(part_id) || d.seal_plug_part_id == Some(part_id))
        .filter_map(|d| library.parts.iter().find(|p| p.id == d.part_id))
        .map(|p| p.label())
        .collect();
    let mut out = Vec::new();
    if !in_harness.is_empty() {
        out.push(format!("{} in the open harness", list_users(&in_harness)));
    }
    if !in_library.is_empty() {
        let names: Vec<&str> = in_library.iter().map(String::as_str).collect();
        out.push(format!("{} in the library", list_users(&names)));
    }
    out
}
