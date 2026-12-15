import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { componentName, connectorName, groundName, pinName, spliceName } from "../src/logic/names.ts";
import { partName } from "../src/model/library.ts";
import type { ComponentInstance, ConnectorInstance, GroundPoint, SpliceInstance } from "../src/model/project.ts";

// Los mismos casos que prueba el núcleo (model/project/names.rs): la regla de los
// nombres está escrita en los dos lados y así no se separa (Martin, 2026-11-26).
type Case = { kind: string; name: string; part_number?: string; short_id: string; cavity_id?: string; description?: string; label: string };
const cases = JSON.parse(readFileSync(new URL("./name-cases.json", import.meta.url), "utf8")) as Case[];
assert.ok(cases.length >= 8);

for (const c of cases) {
  const item = { name: c.name, short_id: c.short_id };
  const label =
    c.kind === "connector"
      ? connectorName(item as ConnectorInstance)
      : c.kind === "pin"
        ? pinName(item as ConnectorInstance, c.cavity_id!)
        : c.kind === "splice"
          ? spliceName(item as SpliceInstance)
          : c.kind === "ground"
            ? groundName(item as GroundPoint)
            : c.kind === "component"
              ? componentName(item as ComponentInstance)
              : c.kind === "part"
                ? partName({ id: Number(c.short_id), name: c.name, part_number: c.part_number ?? "", description: c.description ?? null })
                : assert.fail(`unknown kind ${c.kind}`);
  assert.equal(label, c.label, `${c.kind} ${JSON.stringify(c.name)} ${c.short_id}`);
}

console.log("names: ok");
