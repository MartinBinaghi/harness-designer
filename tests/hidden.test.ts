import assert from "node:assert/strict";
import { asBuilt, NOTHING_HIDDEN } from "../src/logic/hidden.ts";
import type { ProjectData } from "../src/model/project.ts";

// El arnés para dibujar, sin lo que el núcleo dice que está oculto (la wastegate del chasis).
const project = {
  project: {},
  nodes: [
    { id: 2, kind: "breakout", termination_segment_ids: [2, 3] },
    { id: 4, kind: "connector_end", termination_segment_ids: [] },
  ],
  segments: [{ id: 2 }, { id: 3 }],
  connector_instances: [{ id: 2, name: "PDM" }, { id: 3, name: "WASTEGATE" }],
  wire_instances: [{ id: 1 }, { id: 8 }],
  splice_instances: [{ id: 1 }, { id: 3 }],
  ground_points: [],
  twist_groups: [{ id: 1, wire_instance_ids: [1] }, { id: 2, wire_instance_ids: [1, 8] }],
} as unknown as ProjectData;

assert.equal(asBuilt(project, NOTHING_HIDDEN), project, "nothing hidden: the same project");
const built = asBuilt(project, { connector_ids: [3], wire_ids: [1], splice_ids: [1], ground_ids: [], segment_ids: [3], node_ids: [4] });
assert.deepEqual(built.connector_instances.map((c) => c.name), ["PDM"]);
assert.deepEqual(built.wire_instances.map((w) => w.id), [8]);
assert.deepEqual(built.splice_instances.map((s) => s.id), [3]);
assert.deepEqual(built.segments.map((s) => s.id), [2]);
assert.deepEqual(built.nodes.map((n) => [n.id, n.termination_segment_ids]), [[2, [2]]]);
// Un trenzado que queda sin cables se va; el otro sigue con los suyos.
assert.deepEqual(built.twist_groups.map((g) => [g.id, g.wire_instance_ids]), [[2, [8]]]);
// El proyecto entero no se toca (las ediciones van sobre él).
assert.equal(project.wire_instances.length, 2);
console.log("hidden (as built, for drawing): ok");
