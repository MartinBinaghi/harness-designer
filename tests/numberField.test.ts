import assert from "node:assert/strict";
import { readNumber } from "../src/logic/numberField.ts";

assert.equal(readNumber("1.05", {}), 1.05);
assert.equal(readNumber("0", {}), 0);
// Vacío: sin dato si se puede; si no, no sirve (no es un cero).
assert.equal(readNumber(" ", { nullable: true }), null);
assert.equal(readNumber("", {}), undefined);
// Fuera de rango o ilegible: no se toma.
assert.equal(readNumber("-5", {}), undefined);
assert.equal(readNumber("-5", { min: -40 }), -5);
assert.equal(readNumber("0", { positive: true }), undefined);
assert.equal(readNumber("1.5", { max: 1 }), undefined);
assert.equal(readNumber("2.5", { integer: true }), undefined);
assert.equal(readNumber("abc", { nullable: true }), undefined);
console.log("numberField: ok");
