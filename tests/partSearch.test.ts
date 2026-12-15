import assert from "node:assert/strict";
import { bestFirst, libraryPartText, searchParts } from "../src/logic/partSearch.ts";
import { connectorChoices, partNameAndNumber, partNumberBeside, type Library, type Part } from "../src/model/library.ts";

const part = (id: number, name: string | null, part_number: string, description: string | null = null) => ({ id, name, part_number, description, manufacturer: null }) as Part;
const parts = [
  part(1, "DT 12-way female", "DT06-12SA"),
  part(2, "DTM 2-way female", "DTM06-2S"),
  part(3, "DT 2-way female", "DT06-2S", "plug, socket contacts"),
  part(4, null, "Customer dash"),
  part(5, "Thermistor óleo 0.35–0.5", "282-06"),
];
const find = (query: string) => {
  const text = (p: Part) => ({ main: [p.name ?? p.part_number], fallback: [p.part_number, p.description] });
  return bestFirst(searchParts(parts, query, text), query, (p) => p.name ?? p.part_number).map((p) => p.id);
};

assert.deepEqual(find(""), [1, 2, 3, 4, 5]);
assert.deepEqual(find("dt 2"), [3, 2, 1]); // primero el que empieza así
assert.deepEqual(find("female dt 12"), [1]); // las palabras en cualquier orden
assert.deepEqual(bestFirst(["Superseal 1.0 34-way", "Superseal 1.5 3-way"], "superseal 3", (x) => x), ["Superseal 1.5 3-way", "Superseal 1.0 34-way"]);
assert.deepEqual(find("dash"), [4]); // sin nombre, por su número
assert.deepEqual(find("oleo 0.35-0.5"), [5]); // sin acento y con guion común
// El número de una con nombre, solo si ningún nombre coincide.
assert.deepEqual(find("DT06-2S"), [3]);
assert.deepEqual(find("06"), [1, 2, 3, 5]);
assert.deepEqual(find("socket"), [3]);
assert.deepEqual(find("nope"), []);
// En la biblioteca la descripción cuenta como el nombre; el número, no.
assert.deepEqual(searchParts(parts, "socket", (p) => libraryPartText(p)).map((p) => p.id), [3]);

assert.equal(partNumberBeside(parts[2]), "DT06-2S");
assert.equal(partNumberBeside(parts[3]), null); // ya es lo que se muestra
const library = { parts, connector_defs: [{ part_id: 1 }, { part_id: 4 }, { part_id: 3 }], device_defs: [] } as unknown as Library;
assert.equal(partNameAndNumber(library, 3), "DT 2-way female · DT06-2S");
assert.equal(partNameAndNumber(library, 4), "Customer dash");
assert.deepEqual(connectorChoices(library).map((c) => c.label), ["Customer dash", "DT 2-way female", "DT 12-way female"]);

console.log("part search: ok");
