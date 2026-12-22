import assert from "node:assert/strict";
import { allPlaces, movedTo, nodePlaces, placeValue, type Place } from "../src/logic/placement.ts";
import type { ProjectData } from "../src/model/project";

// Motor (1) — breakout (2) — Lambda (3) y un extremo sin conector (4).
const project = {
  project: { main_connector_instance_id: 1 },
  nodes: [{ id: 1, kind: "connector_end" }, { id: 2, kind: "breakout" }, { id: 3, kind: "connector_end" }, { id: 4, kind: "connector_end" }],
  segments: [
    { id: 7, node_a_id: 1, node_b_id: 2, length_mm: 1000 },
    { id: 8, node_a_id: 2, node_b_id: 3, length_mm: 400 },
    { id: 9, node_a_id: 2, node_b_id: 4, length_mm: 50 },
  ],
  connector_instances: [{ id: 1, short_id: "X1", name: "Motor", node_id: 1, cavities: [] }, { id: 2, short_id: "X2", name: "Lambda", node_id: 3, cavities: [] }],
  ground_points: [],
  splice_instances: [],
} as unknown as ProjectData;
const at = (node: number): Place => ({ node_id: node, segment_id: null, offset_from_end_mm: null, offset_from_node_id: null });

// El número y, si hay un conector, cuál es (Martin, 2026-12-22).
assert.deepEqual(nodePlaces(project).map((p) => p.label), ["Motor · node 1", "Breakout 1 · node 2", "Lambda · node 3", "Node 4"]);
assert.deepEqual(allPlaces(project).slice(4).map((p) => [p.value, p.label, p.detail]), [
  ["segment:7", "S7 · Motor – Breakout 1", "1000 mm"],
  ["segment:8", "S8 · Breakout 1 – Lambda", "400 mm"],
  ["segment:9", "S9 · Breakout 1 – Node 4", "50 mm"],
]);

// Del conector a su tramo: se mide desde el conector, sea la punta A o la B.
assert.deepEqual(movedTo(project, at(1), "segment:7"), { node_id: null, segment_id: 7, offset_from_end_mm: 0, offset_from_node_id: 1 });
const onLambda = movedTo(project, at(3), "segment:8");
assert.equal(onLambda.offset_from_node_id, 3);
// De un tramo al de al lado: la misma distancia, desde la punta que comparten si se medía de ahí.
const fromBreakout = { ...onLambda, offset_from_end_mm: 30, offset_from_node_id: 2 };
assert.deepEqual(movedTo(project, fromBreakout, "segment:7"), { node_id: null, segment_id: 7, offset_from_end_mm: 30, offset_from_node_id: 2 });
// Elegir el mismo no cambia nada, y volver a un nodo borra la distancia.
assert.equal(movedTo(project, fromBreakout, "segment:8"), fromBreakout);
assert.deepEqual(movedTo(project, fromBreakout, "node:2"), at(2));
assert.equal(placeValue(fromBreakout), "segment:8");
assert.equal(placeValue(at(2)), "node:2");
