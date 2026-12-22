import assert from "node:assert/strict";
import { browseEnds, endChoices, parseEnd, searchEnds, type EndChoice } from "../src/logic/goesTo.ts";
import type { Library } from "../src/model/library";
import type { ProjectData } from "../src/model/project";

// "Goes to": destinos escritos a mano, por nombre, por ID o por la vía de un dispositivo.
const lib = {
  device_defs: [{ part_id: 9, connectors: [{ id: 3, label: "A", connector_def_id: 1, pins: [{ id: 1, cavity_id: "A6", name: "OUT11", function: "8 A Output 11" }] }] }],
} as unknown as Library;
const proj = {
  nodes: [{ id: 1, kind: "connector_end" }],
  connector_instances: [
    { id: 1, short_id: "X4", name: "Fuel pump", device_connector_id: null, cavities: [{ id: 41, cavity_id: "1" }, { id: 42, cavity_id: "2" }] },
    { id: 2, short_id: "X9", name: "PDM30", device_connector_id: 3, cavities: [{ id: 91, cavity_id: "A6" }, { id: 92, cavity_id: "a6" }] },
  ],
  ground_points: [{ id: 1, short_id: "G1", name: "" }],
  splice_instances: [{ id: 7, short_id: "SP7", name: "Coils pin 2" }],
  component_instances: [],
  wire_instances: [],
} as unknown as ProjectData;
const found = (choices: EndChoice[], text: string) => searchEnds(choices, text).map((c) => c.label);

assert.equal(parseEnd(proj, lib, "X9:A6")?.cavity_assignment_id, 91);
assert.equal(parseEnd(proj, lib, "x9:a6")?.cavity_assignment_id, 92); // la vía distingue mayúsculas
assert.equal(parseEnd(proj, lib, "pdm30 out11")?.cavity_assignment_id, 91); // por nombre de pin del dispositivo
assert.equal(parseEnd(proj, lib, "g1")?.ground_point_id, 1);
assert.equal(parseEnd(proj, lib, "SP: Coils pin 2")?.splice_id, 7); // splice elegido por su nombre
assert.equal(parseEnd(proj, lib, "coils pin 2")?.splice_id, 7); // o solo por el nombre
assert.equal(parseEnd(proj, lib, "sp7")?.splice_id, 7);
assert.equal(parseEnd(proj, lib, "X9:B1"), null);
// Por nombre (Martin, 2026-11-26): la lista ofrece "Fuel pump:2", sin el ID; "X4:2" se sigue aceptando.
const offered = endChoices(proj, lib).filter((c) => !c.hidden).map((c) => c.label);
assert.ok(offered.includes("Fuel pump:2") && !offered.includes("X4:2"));
assert.ok(offered.includes("SP: Coils pin 2") && !offered.includes("SP7") && offered.includes("G1")); // G1 no tiene nombre
assert.equal(parseEnd(proj, lib, "fuel pump:2")?.cavity_assignment_id, 42);
assert.equal(parseEnd(proj, lib, "X4:2")?.cavity_assignment_id, 42);
// Búsqueda de "Goes to" (Martin: "X3:r" y "motor:r" no encontraban nada en la lista de WebView2).
const all = endChoices(proj, lib);
assert.deepEqual(found(all, "X4:2"), ["Fuel pump:2"]); // por el ID, que no se muestra
assert.deepEqual(found(all, "pump:2"), ["Fuel pump:2"]); // por el nombre, en cualquier parte
assert.equal(parseEnd(proj, lib, "fuel pump:2")?.cavity_assignment_id, 42); // y se acepta escrito así
assert.deepEqual(found(all, "X9:a6").slice(0, 2), ["PDM30:a6", "PDM30:A6"]); // la vía con la misma mayúscula primero
assert.deepEqual(found(all, "coils"), ["SP: Coils pin 2"]);
assert.deepEqual(found(all, "sp7"), ["SP: Coils pin 2"]); // por el ID del splice
assert.equal(parseEnd(proj, lib, "sp: coils pin 2")?.splice_id, 7); // sin importar mayúsculas, aunque lleve ":"
{
  // Un splice y una masa con el mismo nombre: lo que se ve en la lista (la masa) gana.
  const clash = { ...proj, ground_points: [{ id: 1, short_id: "G1", name: "GND" }], splice_instances: [{ id: 7, short_id: "SP7", name: "GND" }] } as unknown as ProjectData;
  assert.equal(parseEnd(clash, lib, "GND")?.ground_point_id, 1);
  assert.equal(parseEnd(clash, lib, "gnd")?.ground_point_id, 1);
  assert.equal(parseEnd(clash, lib, "SP: GND")?.splice_id, 7);
  // Dos conectores con el mismo nombre: en la lista llevan su ID y cada uno va al suyo.
  const twins = {
    ...proj,
    connector_instances: [
      { id: 1, short_id: "X4", name: "Coil", device_connector_id: null, cavities: [{ id: 41, cavity_id: "1" }] },
      { id: 3, short_id: "X5", name: "coil", device_connector_id: null, cavities: [{ id: 51, cavity_id: "1" }] },
    ],
  } as unknown as ProjectData;
  assert.deepEqual(found(endChoices(twins, lib), "coil:1"), ["coil:1 (X5)", "Coil:1 (X4)"]); // el de las mismas mayúsculas primero
  assert.equal(parseEnd(twins, lib, "coil:1 (X5)")?.cavity_assignment_id, 51);
  assert.equal(parseEnd(twins, lib, "Coil:1"), null); // sin el ID no se sabe cuál
  assert.equal(parseEnd(twins, lib, "X5:1")?.cavity_assignment_id, 51);
}
assert.deepEqual(found(all, "  "), []);
// Pines en paralelo (mismo nombre en dos vías): "Goes to" lleva la vía para saber a cuál va.
const par = { ...lib, device_defs: [{ part_id: 9, connectors: [{ id: 3, pins: [{ id: 1, cavity_id: "A6", name: "OUT1" }, { id: 2, cavity_id: "a6", name: "OUT1" }] }] }] } as unknown as Library;
assert.equal(parseEnd(proj, par, "PDM30 OUT1 (a6)")?.cavity_assignment_id, 92);
assert.equal(parseEnd(proj, par, "PDM30 OUT1"), null);

// Qué es cada vía, para no ir a mirarlo a su conector (Martin, 2026-12-22).
{
  const end = (id: number | null) => ({ kind: "cavity", cavity_assignment_id: id, splice_id: null, ground_point_id: null, component_instance_id: null, node_id: null });
  const splice = { ...end(null), kind: "splice", splice_id: 7 };
  const wired = {
    ...proj,
    wire_instances: [
      { id: 1, specific_name: "Pump +", end_a: end(41), end_b: splice },
      { id: 2, specific_name: "Pump -", end_a: end(null), end_b: end(42) }, // todavía sin destino
    ],
  } as unknown as ProjectData;
  const choices = endChoices(wired, lib);
  const detail = (label: string) => choices.find((c) => c.label === label && !c.hidden)?.detail;
  assert.equal(detail("Fuel pump:1"), "Pump + → SP: Coils pin 2");
  assert.equal(detail("Fuel pump:2"), "Pump - · no destination yet");
  assert.equal(detail("PDM30:A6"), "OUT11 · 8 A Output 11 · free"); // lo que dice el dispositivo
  assert.equal(detail("PDM30:a6"), "free");
  assert.equal(detail("SP: Coils pin 2"), "1 wire");
  assert.equal(detail("G1"), "no wires yet");
  // Se busca también por lo que es, después de lo que coincide por nombre.
  assert.deepEqual(found(choices, "pump -"), ["Fuel pump:2"]);
  assert.deepEqual(found(choices, "pump"), ["Fuel pump:1", "Fuel pump:2"]);
  assert.deepEqual(found(choices, "output 11"), ["PDM30:A6"]);
  assert.deepEqual(found(choices, "out11"), ["PDM30:A6"]); // una sola vez, aunque tenga dos nombres

  // Con el campo vacío: primero la vía que espera la misma función; después, a dónde se puede ir.
  const browse = browseEnds(wired, choices, "PUMP -", end(91));
  assert.deepEqual(browse.map((b) => [b.label, b.detail, b.opens ?? false]), [
    ["Fuel pump:2", "Pump - · no destination yet", false],
    ["Fuel pump:", "2 pins, 0 free", true],
    ["SP: Coils pin 2", "1 wire", false],
    ["G1", "no wires yet", false],
  ]);
  // Ni la propia vía ni el propio conector.
  assert.deepEqual(browseEnds(wired, choices, "pump -", end(41)).map((b) => b.label), ["PDM30:", "SP: Coils pin 2", "G1"]);
}

// Un destino escrito completo es el primero, aunque otro de más arriba lo contenga: es el que elige Enter.
{
  const pins = (ids: string[], from: number) => ids.map((cavity_id, i) => ({ id: from + i, cavity_id }));
  const alike = {
    ...proj,
    connector_instances: [
      { id: 1, short_id: "X1", name: "ECU Motor", device_connector_id: null, cavities: pins(["1", "12"], 10) },
      { id: 2, short_id: "X2", name: "Motor", device_connector_id: null, cavities: pins(["12", "1", "N", "n"], 20) },
    ],
    splice_instances: [{ id: 1, short_id: "SP1", name: "12V+ INJ" }, { id: 2, short_id: "SP2", name: "12V+" }],
  } as unknown as ProjectData;
  const choices = endChoices(alike, lib);
  for (const text of ["SP: 12V+", "sp: 12v+", "12V+", "Motor:1", "motor:1", "X2:1", "motor:n", "motor:N", "SP2"]) {
    assert.deepEqual(searchEnds(choices, text)[0].end, parseEnd(alike, lib, text), text);
  }
}

// Un conector grande entra entero en la lista (la de 50 dejaba afuera 11 vías del de motor).
{
  const big = { ...proj, connector_instances: [{ id: 1, short_id: "X1", name: "Motor", device_connector_id: null, cavities: Array.from({ length: 128 }, (_, i) => ({ id: i + 1, cavity_id: String(i + 1) })) }] } as unknown as ProjectData;
  assert.equal(found(endChoices(big, lib), "Motor:").length, 128);
}

// Dos equipos con el mismo nombre: "PDM30 OUT11" no dice cuál, y no se adivina.
{
  const two = { ...proj, connector_instances: [proj.connector_instances[1], { ...proj.connector_instances[1], id: 5, short_id: "X12", cavities: [{ id: 95, cavity_id: "A6" }] }] } as unknown as ProjectData;
  assert.equal(parseEnd(two, lib, "PDM30 OUT11"), null);
  assert.equal(parseEnd(two, lib, "PDM30:A6 (X12)")?.cavity_assignment_id, 95);
}
