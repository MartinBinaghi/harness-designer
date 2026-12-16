// Chequeo de los conectores vistos desde arriba (diagrama de armado). Uso: pnpm test (todos) o node tests/<archivo>
import assert from "node:assert/strict";
import { connectorFace } from "../src/logic/connectorFace.ts";
import { connectorSilhouette, NO_PART, RING, silhouetteScale, type Silhouette } from "../src/logic/connectorSilhouette.ts";
import { ROW_HEIGHT } from "../src/logic/diagramLayout.ts";
import type { ConnectorDef } from "../src/model/library.ts";

const draw = (series: string | null, gender: "male" | "female", ways: number, partNumber: string | null = null) => {
  const def = { series, gender, cavities: Array.from({ length: ways }, (_, i) => ({ cavity_id: String(i + 1), contact_size: "20" })) } as ConnectorDef;
  return connectorSilhouette(def, partNumber, connectorFace(def, {}));
};
const has = (s: Silhouette, tone: string) => s.parts.some((p) => p.tone === tone);

// El ancho sigue a las vías; la ficha Deutsch lleva la cuña naranja y el receptáculo no.
assert.ok(draw("DT", "female", 12).width > draw("DT", "female", 2).width);
assert.ok(has(draw("DTM", "female", 4), "lock") && !has(draw("DTM", "male", 4), "lock"));

// Circulares: ficha o receptáculo según el número de parte, no según el género.
const plug = draw("MIL-DTL-26482 II", "male", 61, "MS3476L24-61P");
const receptacle = draw("MIL-DTL-26482 II", "male", 26, "MS3470L16-26P");
assert.equal(plug.length, 30);
assert.equal(receptacle.length, 29);
assert.equal(draw("MIL-DTL-38999 III", "female", 66, "D38999/26WF35SN").length, plug.length);
assert.equal(draw("MIL-DTL-38999 III", "female", 66, "D38999/20WF35SN").length, receptacle.length);
assert.equal(draw("MIL-DTL-38999 I", "female", 66, "MS27467T17F35S").length, plug.length);
assert.equal(draw("MIL-DTL-38999 I", "female", 66, "MS27466T17F35S").length, receptacle.length);
assert.equal(draw("AS", "female", 37, "AS614-35SN").material, "black");

// Una familia sin dibujo propio también se ve, y un ojal es un ojal.
assert.equal(draw(null, "female", 3).material, "unknown");
assert.equal(draw("Ring terminal", "male", 1), RING);

// Todas: la parte de atrás no es más ancha que la pieza, y la más ancha no pisa la fila de al lado.
const all = [
  NO_PART, RING, plug, receptacle,
  ...["DT", "DTM", "DTP", "Superseal 1.5", "Superseal 1.0", "VAG", "Bosch BAK", "Bosch Kompakt", "Mini Timer", "GT 150", "Mini thermocouple K", "otra"].flatMap((series) =>
    [1, 2, 3, 4, 6, 12, 34, 105].flatMap((ways) => [draw(series, "male", ways), draw(series, "female", ways)]),
  ),
  draw("Marelli SRG14x", "female", 105),
];
// A escala, la misma que el mazo, pero nunca tan chico que no se reconozca.
assert.equal(silhouetteScale(draw("DTM", "female", 4), 2.5), 2.5);
assert.equal(silhouetteScale(draw("DTM", "female", 4), 0.3), 1.6);
for (const s of all) {
  assert.ok(s.back <= s.width && s.length > 0);
  for (const pxPerMm of [null, 0.5, 3]) assert.ok(s.width * silhouetteScale(s, pxPerMm) <= ROW_HEIGHT - 9.9);
  for (const p of s.parts) assert.doesNotMatch(p.d, /NaN|undefined/);
}
