//! Partes que el arnés usa y la biblioteca abierta no tiene.

use super::{error, Finding};
use crate::model::library::Library;
use crate::model::project::ProjectData;
use crate::part_uses::{list_users, part_uses, PartKind, PartUse};
use std::collections::BTreeMap;

/// Un error por parte, no uno por cada elemento que la usa (con otra biblioteca
/// serían cientos).
pub(super) fn check_parts_in_library(data: &ProjectData, library: &Library) -> Vec<Finding> {
    let mut missing: BTreeMap<(PartKind, i64), Vec<PartUse>> = BTreeMap::new();
    for u in part_uses(data) {
        if !u.kind.is_in(library, u.part_id) {
            missing.entry((u.kind, u.part_id)).or_default().push(u);
        }
    }
    missing
        .into_iter()
        .map(|((kind, id), uses)| {
            let users: Vec<&str> = uses.iter().map(|u| u.user.as_str()).collect();
            let finding = error(format!(
                "{} {} a {} that isn't in the open library (#{id}): diameters, checks and costs don't have its data. Open the library this harness was made with, or choose another one",
                list_users(&users),
                if uses.len() == 1 { "uses" } else { "use" },
                kind.noun(),
            ));
            match uses[0].target.clone() {
                Some(target) => finding.at(target),
                None => finding,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::checks::test_fixtures::*;
    use crate::checks::FindingTarget;
    use crate::part_uses::users_of;

    #[test]
    fn a_part_the_library_doesnt_have_is_one_error_for_all_its_users() {
        let mut data = segment_with_one_wire();
        for id in 2..=5 {
            data.wire_instances
                .push(crate::model::project::WireInstance {
                    id,
                    short_id: format!("W00{id}"),
                    ..data.wire_instances[0].clone()
                });
        }
        let mut library = library_with_wire_def(1.0);
        library.connector_defs = vec![connector_def_with_contact(10, 50)];
        assert!(check_parts_in_library(&data, &library).is_empty());

        library.wire_defs.clear();
        let found = check_parts_in_library(&data, &library);
        assert_eq!(found.len(), 1);
        assert!(found[0]
            .message
            .starts_with("W001, W002, W003 and 2 more use a wire type that isn't"));
        assert_eq!(found[0].target, Some(FindingTarget::Wire { id: 1 }));

        // El mismo número con otro tipo de parte (otra biblioteca) tampoco sirve.
        library.connector_defs = vec![connector_def_with_contact(100, 50)];
        assert_eq!(check_parts_in_library(&data, &library).len(), 2);
    }

    #[test]
    fn a_part_in_use_says_who_uses_it() {
        let data = segment_with_one_wire();
        let mut library = library_with_wire_def(1.0);
        library.connector_defs = vec![connector_def_with_contact(10, 50)];
        library.parts = vec![crate::model::library::Part {
            id: 10,
            part_number: "DT06-2S".into(),
            name: None,
            manufacturer: None,
            description: None,
            category: "connector".into(),
            purchase_unit: "unit".into(),
            qty_per_pack: 1.0,
            price_usd: None,
            price_date: None,
        }];
        let of = |id| users_of(Some(&data), &library, id);
        assert_eq!(of(100), ["W001 in the open harness"]);
        assert_eq!(of(10), ["A, B in the open harness"]);
        assert_eq!(of(50), ["DT06-2S in the library"]);
        assert!(of(999).is_empty());
        assert!(users_of(None, &library, 100).is_empty());
    }
}
