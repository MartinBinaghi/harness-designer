//! Lo que se arma de verdad: el arnés sin lo que se ocultó (Martin,
//! 2026-12-21: esta versión del chasis no lleva la wastegate). Se ocultan a
//! mano conectores y splices, y se van con ellos:
//! - sus cables;
//! - un splice al que, con eso, le queda un solo cable: ese cable ya no une nada
//!   y se va también (y así siguiendo por los splices);
//! - los splices y masas a los que no les queda ningún cable;
//! - la rama que llevaba solo a lo oculto: los tramos y breakouts que quedan
//!   colgando sin nada, mientras ningún splice o componente que sigue esté encima.
//!
//! La wastegate: sus 3 cables van a SP17 y de ahí uno a SP20, donde llegan 3
//! salidas del PDM. Oculta la wastegate, a SP17 le queda solo el cable a SP20 y
//! se van los dos; SP20 sigue con los 3 del PDM: para el programa no se
//! distinguen de un puente que sí se usa (Martin eligió no adivinarlo), así que
//! se oculta también SP20, a mano, y las 3 vías del PDM quedan sin cable.
//!
//! El conector principal no se oculta. Las cuentas (corte, materiales, costos,
//! Checks, "Termina en") se hacen sobre `as_built`; la pantalla dibuja sin lo
//! de `Hidden`, y edita el proyecto entero.

use std::collections::{BTreeSet, HashMap, HashSet};

use serde::Serialize;

use super::{ProjectData, WireEnd};

/// Lo que no va en esta versión del arnés, por id.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Hidden {
    pub connector_ids: BTreeSet<i64>,
    pub wire_ids: BTreeSet<i64>,
    pub splice_ids: BTreeSet<i64>,
    pub ground_ids: BTreeSet<i64>,
    pub segment_ids: BTreeSet<i64>,
    pub node_ids: BTreeSet<i64>,
}

impl Hidden {
    pub fn is_empty(&self) -> bool {
        self.connector_ids.is_empty() && self.splice_ids.is_empty()
    }
}

pub fn hidden(data: &ProjectData) -> Hidden {
    let main = data.project.main_connector_instance_id;
    let connector_ids: BTreeSet<i64> = data
        .connector_instances
        .iter()
        .filter(|c| c.hidden && Some(c.id) != main)
        .map(|c| c.id)
        .collect();
    let marked_splices: BTreeSet<i64> = data
        .splice_instances
        .iter()
        .filter(|s| s.hidden)
        .map(|s| s.id)
        .collect();
    if connector_ids.is_empty() && marked_splices.is_empty() {
        return Hidden::default();
    }
    let hidden_cavities: HashSet<i64> = data
        .connector_instances
        .iter()
        .filter(|c| connector_ids.contains(&c.id))
        .flat_map(|c| c.cavities.iter().map(|cav| cav.id))
        .collect();
    let splice_of = |e: &WireEnd| {
        if e.kind == "splice" {
            e.splice_id
        } else {
            None
        }
    };

    // Los cables de lo que se ocultó a mano.
    let mut wires: BTreeSet<i64> = data
        .wire_instances
        .iter()
        .filter(|w| {
            [&w.end_a, &w.end_b].iter().any(|e| {
                (e.kind == "cavity"
                    && e.cavity_assignment_id
                        .is_some_and(|id| hidden_cavities.contains(&id)))
                    || splice_of(e).is_some_and(|s| marked_splices.contains(&s))
            })
        })
        .map(|w| w.id)
        .collect();

    let mut by_splice: HashMap<i64, Vec<i64>> = HashMap::new();
    for w in &data.wire_instances {
        for s in [splice_of(&w.end_a), splice_of(&w.end_b)]
            .into_iter()
            .flatten()
        {
            by_splice.entry(s).or_default().push(w.id);
        }
    }
    // Un splice que perdió cables y le queda uno: ese cable ya no une nada.
    loop {
        let before = wires.len();
        for ws in by_splice.values() {
            let left: Vec<i64> = ws.iter().copied().filter(|w| !wires.contains(w)).collect();
            if left.len() == 1 && left.len() < ws.len() {
                wires.insert(left[0]);
            }
        }
        if wires.len() == before {
            break;
        }
    }

    // Splices y masas que tenían cables y se quedaron sin ninguno.
    let emptied = |had: &mut dyn Iterator<Item = i64>| {
        let had: Vec<i64> = had.collect();
        !had.is_empty() && had.iter().all(|w| wires.contains(w))
    };
    let splice_ids: BTreeSet<i64> = data
        .splice_instances
        .iter()
        .filter(|s| {
            marked_splices.contains(&s.id)
                || emptied(&mut by_splice.get(&s.id).into_iter().flatten().copied())
        })
        .map(|s| s.id)
        .collect();
    let ground_ids: BTreeSet<i64> = data
        .ground_points
        .iter()
        .filter(|g| {
            emptied(
                &mut data
                    .wire_instances
                    .iter()
                    .filter(|w| {
                        [&w.end_a, &w.end_b]
                            .iter()
                            .any(|e| e.kind == "ground" && e.ground_point_id == Some(g.id))
                    })
                    .map(|w| w.id),
            )
        })
        .map(|g| g.id)
        .collect();

    // La rama que llevaba solo a lo oculto.
    let shows_something = |node: i64| {
        data.connector_instances
            .iter()
            .any(|c| c.node_id == node && !connector_ids.contains(&c.id))
            || data
                .ground_points
                .iter()
                .any(|g| g.node_id == node && !ground_ids.contains(&g.id))
            || data
                .splice_instances
                .iter()
                .any(|s| s.node_id == Some(node) && !splice_ids.contains(&s.id))
            || data
                .component_instances
                .iter()
                .any(|c| c.node_id == Some(node))
            || data.wire_instances.iter().any(|w| {
                !wires.contains(&w.id)
                    && [&w.end_a, &w.end_b]
                        .iter()
                        .any(|e| e.kind == "loose" && e.node_id == Some(node))
            })
    };
    let carries_something = |segment: i64| {
        data.splice_instances
            .iter()
            .any(|s| s.segment_id == Some(segment) && !splice_ids.contains(&s.id))
            || data
                .component_instances
                .iter()
                .any(|c| c.segment_id == Some(segment))
    };
    let had_hidden = |node: i64| {
        data.connector_instances
            .iter()
            .any(|c| c.node_id == node && connector_ids.contains(&c.id))
            || data
                .ground_points
                .iter()
                .any(|g| g.node_id == node && ground_ids.contains(&g.id))
            || data
                .splice_instances
                .iter()
                .any(|s| s.node_id == Some(node) && splice_ids.contains(&s.id))
    };
    let mut prunable: HashSet<i64> = data
        .nodes
        .iter()
        .map(|n| n.id)
        .filter(|&n| had_hidden(n) && !shows_something(n))
        .collect();
    let mut segment_ids = BTreeSet::new();
    let mut node_ids = BTreeSet::new();
    loop {
        let before = (segment_ids.len(), node_ids.len());
        let live: Vec<_> = data
            .segments
            .iter()
            .filter(|s| !segment_ids.contains(&s.id))
            .collect();
        let degree = |n: i64| {
            live.iter()
                .filter(|s| s.node_a_id == n || s.node_b_id == n)
                .count()
        };
        for &n in prunable.iter() {
            if node_ids.contains(&n) {
                continue;
            }
            match degree(n) {
                0 => {
                    node_ids.insert(n);
                }
                1 => {
                    let s = live
                        .iter()
                        .find(|s| s.node_a_id == n || s.node_b_id == n)
                        .unwrap();
                    if carries_something(s.id) {
                        continue;
                    }
                    segment_ids.insert(s.id);
                    node_ids.insert(n);
                }
                _ => {}
            }
        }
        // Un breakout al que no le queda más que el tramo que llega, se va también.
        let live: Vec<_> = data
            .segments
            .iter()
            .filter(|s| !segment_ids.contains(&s.id))
            .collect();
        for node in &data.nodes {
            let touched = data.segments.iter().any(|s| {
                segment_ids.contains(&s.id) && (s.node_a_id == node.id || s.node_b_id == node.id)
            });
            let left = live
                .iter()
                .filter(|s| s.node_a_id == node.id || s.node_b_id == node.id)
                .count();
            if touched
                && node.kind == "breakout"
                && left <= 1
                && !node_ids.contains(&node.id)
                && !shows_something(node.id)
            {
                prunable.insert(node.id);
            }
        }
        if (segment_ids.len(), node_ids.len()) == before {
            break;
        }
    }

    Hidden {
        connector_ids,
        wire_ids: wires,
        splice_ids,
        ground_ids,
        segment_ids,
        node_ids,
    }
}

/// El arnés como se arma: sin lo de `hidden`. Lo que apuntaba a algo oculto
/// (un cable en un trenzado, el tramo de la punta de un boot) se saca con él,
/// así que no deja referencias colgadas que no estuvieran.
pub fn as_built(data: &ProjectData, hidden: &Hidden) -> ProjectData {
    if hidden.is_empty() {
        return data.clone();
    }
    let mut built = data.clone();
    built
        .connector_instances
        .retain(|c| !hidden.connector_ids.contains(&c.id));
    built
        .wire_instances
        .retain(|w| !hidden.wire_ids.contains(&w.id));
    built
        .splice_instances
        .retain(|s| !hidden.splice_ids.contains(&s.id));
    built
        .ground_points
        .retain(|g| !hidden.ground_ids.contains(&g.id));
    built
        .segments
        .retain(|s| !hidden.segment_ids.contains(&s.id));
    built.nodes.retain(|n| !hidden.node_ids.contains(&n.id));
    for n in &mut built.nodes {
        n.termination_segment_ids
            .retain(|s| !hidden.segment_ids.contains(s));
    }
    for g in &mut built.twist_groups {
        g.wire_instance_ids.retain(|w| !hidden.wire_ids.contains(w));
    }
    built
        .twist_groups
        .retain(|g| !g.wire_instance_ids.is_empty());
    let cables: HashSet<i64> = built
        .wire_instances
        .iter()
        .filter_map(|w| w.cable_instance_id)
        .collect();
    built.cable_instances.retain(|c| cables.contains(&c.id));
    built
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::project::test_fixtures::wastegate_project;

    // X1 ECU (principal) en el nodo 1; breakout 2; X2 PDM en el nodo 3; X3 WASTEGATE en el 4.
    // WASTEGATE A, B, C (W1–W3) → SP1 → (W4) → SP2 ← PDM 2, 4, 6 (W5–W7).
    // PDM 8 → SP3 (W8) → ECU 1 y ECU 2 (W9, W10).

    #[test]
    fn hiding_the_wastegate_takes_its_wires_the_splice_left_with_one_and_its_branch() {
        let mut p = wastegate_project();
        assert!(hidden(&p).is_empty(), "nothing hidden until something is");

        p.connector_instances[2].hidden = true;
        let h = hidden(&p);
        assert_eq!(h.connector_ids, BTreeSet::from([3]));
        // Sus 3 cables y, como a SP1 le queda solo W4, también W4 y SP1.
        assert_eq!(h.wire_ids, BTreeSet::from([1, 2, 3, 4]));
        assert_eq!(h.splice_ids, BTreeSet::from([1]));
        // La rama al nodo 4; el breakout 2 sigue (lleva al PDM).
        assert_eq!(h.segment_ids, BTreeSet::from([3]));
        assert_eq!(h.node_ids, BTreeSet::from([4]));
    }

    #[test]
    fn a_hidden_splice_takes_its_wires_and_the_pdm_pins_are_left_free() {
        // SP2 sigue con los 3 del PDM: se oculta a mano.
        let mut p = wastegate_project();
        p.connector_instances[2].hidden = true;
        p.splice_instances[1].hidden = true;
        let h = hidden(&p);
        assert_eq!(h.wire_ids, BTreeSet::from([1, 2, 3, 4, 5, 6, 7]));
        assert_eq!(h.splice_ids, BTreeSet::from([1, 2]));
        let built = as_built(&p, &h);
        assert_eq!(
            built
                .wire_instances
                .iter()
                .map(|w| w.id)
                .collect::<Vec<_>>(),
            vec![8, 9, 10]
        );
        assert!(crate::model::project::dangling_references(&built).is_empty());
    }

    #[test]
    fn a_splice_that_still_joins_two_wires_stays_even_on_one_connector() {
        // Oculto el PDM: SP3 queda uniendo ECU 1 y ECU 2 (podría ser un puente que se usa): sigue.
        let mut p = wastegate_project();
        p.connector_instances[1].hidden = true;
        let h = hidden(&p);
        assert!(h.wire_ids.contains(&8));
        assert!(!h.wire_ids.contains(&9) && !h.wire_ids.contains(&10));
        assert!(!h.splice_ids.contains(&3));
        // A SP2 le queda solo W4: se va, y SP1 sigue con los 3 de la wastegate.
        assert!(h.wire_ids.contains(&4) && h.splice_ids.contains(&2));
        assert!(!h.splice_ids.contains(&1));
    }

    #[test]
    fn the_main_connector_is_never_hidden() {
        let mut p = wastegate_project();
        p.connector_instances[0].hidden = true;
        assert!(hidden(&p).is_empty());
    }
}
