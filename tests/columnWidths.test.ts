import assert from "node:assert/strict";
import { columnWidths, MIN_COLUMN, resizedColumns, type ColumnSize } from "../src/logic/columnWidths.ts";

const columns: ColumnSize[] = [
  { id: "id", width: 60 },
  { id: "name", width: 120, min: 80, grow: 2 },
  { id: "to", width: 120, min: 100, grow: 1 },
  { id: "actions", width: 40 },
];
const total = (w: number[]) => w.reduce((a, b) => a + b, 0);

// Lo que sobra va a las que crecen, en proporción, y la tabla ocupa justo su lugar.
assert.deepEqual(columnWidths(columns, {}, 640), [60, 320, 220, 40]);
assert.equal(total(columnWidths(columns, {}, 641)), 641);
// Lo que falta sale de las que se pueden achicar; después, la tabla se desplaza.
assert.deepEqual(columnWidths(columns, {}, 310), [60, 100, 110, 40]);
assert.deepEqual(columnWidths(columns, {}, 100), [60, 80, 100, 40]);
// La que eligió el usuario no se toca.
assert.deepEqual(columnWidths(columns, { name: 200 }, 640), [60, 200, 340, 40]);
assert.deepEqual(columnWidths(columns, { name: 200 }, 100), [60, 200, 100, 40]);
assert.deepEqual(columnWidths(columns, { id: 60, name: 90, to: 90, actions: 40 }, 640), [60, 90, 90, 40]);

// Al mover un borde, las de la izquierda quedan como están y las de la derecha absorben: el borde sigue al mouse.
{
  const before = columnWidths(columns, {}, 640);
  const chosen = resizedColumns(columns, {}, before, 1, before[1] + 50);
  assert.deepEqual(chosen, { id: 60, name: 370 });
  assert.deepEqual(columnWidths(columns, chosen, 640), [60, 370, 170, 40]);
  assert.equal(resizedColumns(columns, {}, before, 1, -20).name, MIN_COLUMN);
}
