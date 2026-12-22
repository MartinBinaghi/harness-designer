import { useState } from "react";
import type { AccessoryDef, AccessoryDefConnectorMatch, ComponentDef, ContactDef, CoveringDef, SealPlugDef, SpliceDef, TMoldDef, TMoldLeg, WireDef } from "../../model/library";
import { TrashIcon } from "../../components/icons";
import { addPart, updatePart, updateSubtype } from "../../logic/libraryEdit";
import { libraryPartText, searchParts } from "../../logic/partSearch";
import { FilterBar, NewPart, PART_COLUMNS, PartFields, type TabProps } from "./shared";
import { DataTable, type Column } from "../../components/DataTable";
import { NumberInput } from "../../components/NumberInput";

/**
 * Pestañas de la biblioteca que son una tabla editable por tipo de parte:
 * contactos, tapones, cables, splices, componentes, coberturas, accesorios y
 * moldes en T.
 */

const DELETE_COLUMN: Column = { id: "actions", width: 44 };
const CONTACTS_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "gender", label: "Gender", width: 92 },
  { id: "contact-size", label: "Contact size", width: 108 },
  { id: "min-gauge", label: "Min. gauge", width: 98 },
  { id: "max-gauge", label: "Max. gauge", width: 98 },
  { id: "max-current", label: "Max. A", width: 74, numeric: true, title: "Maximum continuous current of the contact, from the manufacturer" },
  DELETE_COLUMN,
];
const SEAL_PLUGS_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "contact-size", label: "Contact size", width: 108 },
  DELETE_COLUMN,
];
const WIRE_TYPES_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "gauge", label: "Gauge", width: 88 },
  { id: "spec", label: "Spec", width: 120 },
  { id: "color", label: "Color", width: 90 },
  { id: "diameter", label: "OD (mm)", width: 84, numeric: true },
  { id: "cut-margin", label: "Cut margin %", width: 112, numeric: true },
  { id: "free-air", label: "Free air A", width: 94, numeric: true, title: "Current of a single wire in free air, 40 °C ambient and 60 °C rise, per conductor (the base library uses Raychem's). The capacity where it runs is worked out from the bundle and the harness ambient." },
  { id: "max-temperature", label: "Max. °C", width: 82, numeric: true, title: "Maximum temperature the wire takes (°C; 150 for M22759/32)" },
  { id: "resistance", label: "mΩ/m", width: 76, numeric: true, title: "Conductor resistance at 20 °C, per conductor" },
  { id: "conductors", label: "Conductors", width: 104, numeric: true, title: "More than 1: a bought multi-conductor cable (twisted pair, multicore). In the harness its conductors are the wires of one cable (WC), cut and bought once; OD is the whole cable's." },
  DELETE_COLUMN,
];
const SPLICE_TYPES_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "min-gauge", label: "Min. gauge", width: 98 },
  { id: "max-gauge", label: "Max. gauge", width: 98 },
  { id: "max-wires", label: "Max. wires", width: 96, numeric: true },
  DELETE_COLUMN,
];
const COMPONENTS_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "type", label: "Type", width: 120 },
  { id: "value", label: "Value", width: 100 },
  { id: "package", label: "Package", width: 110 },
  DELETE_COLUMN,
];
const COVERINGS_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "supplied", label: "Supplied (mm)", width: 118, numeric: true },
  { id: "shrunk", label: "Shrunk (mm)", width: 112, numeric: true },
  { id: "wall", label: "Wall (mm)", width: 94, numeric: true },
  { id: "adhesive", label: "Adhesive", width: 86 },
  DELETE_COLUMN,
];
const BOOTS_COLUMNS: Column[] = [
  ...PART_COLUMNS,
  { id: "orientation", label: "Orientation", width: 108 },
  { id: "cable-min", label: "Cable min (mm)", width: 122, numeric: true },
  { id: "cable-max", label: "Cable max (mm)", width: 126, numeric: true },
  { id: "leg", label: "Leg (mm)", width: 84, numeric: true },
  { id: "overlap", label: "Overlap (mm)", width: 112, numeric: true },
  { id: "compatible", label: "Compatible (series:shell, …)", width: 220, min: 110, grow: 2 },
  DELETE_COLUMN,
];
const T_MOLD_COLUMNS: Column[] = [...PART_COLUMNS, { id: "overlap", label: "Overlap (mm)", width: 112, numeric: true }, DELETE_COLUMN];

export function ContactDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");
  const [genderFilter, setGenderFilter] = useState("");

  const visible = searchParts(library.contact_defs.filter((cd) => !genderFilter || cd.gender === genderFilter), search, (cd) => libraryPartText(partById(cd.part_id), cd.contact_size));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="contact"
            library={library}
            setLibrary={setLibrary}
            make={(naming) =>
              addPart(library, "contact", naming, "contact_defs", (partId) => ({
                part_id: partId,
                gender: "male",
                contact_size: "",
                gauge_min: null,
                gauge_max: null,
                max_current_a: null,
              }))
            }
            onAdded={() => {
              setSearch("");
              setGenderFilter("");
            }}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer, size…"
        count={visible.length}
        total={library.contact_defs.length}
      >
        <select value={genderFilter} onChange={(e) => setGenderFilter(e.currentTarget.value)}>
          <option value="">All genders</option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
      </FilterBar>
      <DataTable id="library-contacts" columns={CONTACTS_COLUMNS}>
          {visible.map((cd) => {
            const part = partById(cd.part_id);
            if (!part) return null;
            return (
              <tr key={cd.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td>
                  <select value={cd.gender} onChange={(e) => setLibrary(updateSubtype<"contact_defs", ContactDef>(library, "contact_defs", cd.part_id, { gender: e.currentTarget.value as ContactDef["gender"] }))}>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </select>
                </td>
                <td><input value={cd.contact_size} onChange={(e) => setLibrary(updateSubtype<"contact_defs", ContactDef>(library, "contact_defs", cd.part_id, { contact_size: e.currentTarget.value }))} /></td>
                <td><input value={cd.gauge_min ?? ""} onChange={(e) => setLibrary(updateSubtype<"contact_defs", ContactDef>(library, "contact_defs", cd.part_id, { gauge_min: e.currentTarget.value || null }))} /></td>
                <td><input value={cd.gauge_max ?? ""} onChange={(e) => setLibrary(updateSubtype<"contact_defs", ContactDef>(library, "contact_defs", cd.part_id, { gauge_max: e.currentTarget.value || null }))} /></td>
                <td className="num">
                  <NumberInput nullable value={cd.max_current_a} positive placeholder="—" onCommit={(v) => setLibrary(updateSubtype<"contact_defs", ContactDef>(library, "contact_defs", cd.part_id, { max_current_a: v }))} />
                </td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("contact_defs", cd.part_id)} title="Delete" aria-label="Delete contact">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

export function SealPlugDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");

  const visible = searchParts(library.seal_plug_defs, search, (sp) => libraryPartText(partById(sp.part_id), sp.contact_size));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="seal plug"
            library={library}
            setLibrary={setLibrary}
            make={(naming) => addPart(library, "seal_plug", naming, "seal_plug_defs", (partId) => ({ part_id: partId, contact_size: "" }))}
            onAdded={() => setSearch("")}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer, size…"
        count={visible.length}
        total={library.seal_plug_defs.length}
      />
      <DataTable id="library-seal-plugs" columns={SEAL_PLUGS_COLUMNS}>
          {visible.map((sp) => {
            const part = partById(sp.part_id);
            if (!part) return null;
            return (
              <tr key={sp.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td><input value={sp.contact_size} onChange={(e) => setLibrary(updateSubtype<"seal_plug_defs", SealPlugDef>(library, "seal_plug_defs", sp.part_id, { contact_size: e.currentTarget.value }))} /></td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("seal_plug_defs", sp.part_id)} title="Delete" aria-label="Delete seal plug">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

/**
 * Conductores de un tipo de cable: uno (cable simple) no lleva lista; más de
 * uno, uno por conductor, con ids únicos en toda la biblioteca. Los que ya
 * estaban se conservan.
 */
function withConductorCount(library: TabProps["library"], wd: WireDef, count: number): WireDef["conductors"] {
  if (count < 2) return [];
  let next = Math.max(0, ...library.wire_defs.flatMap((d) => d.conductors.map((c) => c.id))) + 1;
  const kept = wd.conductors.slice(0, count);
  const added = Array.from({ length: count - kept.length }, () => ({ id: next++, label: null, gauge: null, color: null, is_shield: false }));
  return [...kept, ...added];
}

export function WireDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");
  const [gaugeFilter, setGaugeFilter] = useState("");
  const gauges = Array.from(new Set(library.wire_defs.map((wd) => wd.gauge))).sort();

  const visible = searchParts(library.wire_defs.filter((wd) => !gaugeFilter || wd.gauge === gaugeFilter), search, (wd) => libraryPartText(partById(wd.part_id), wd.gauge, wd.spec, wd.color));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="wire"
            library={library}
            setLibrary={setLibrary}
            make={(naming) =>
              addPart(library, "wire", naming, "wire_defs", (partId) => ({
                part_id: partId,
                gauge: "",
                spec: null,
                color: null,
                outer_diameter_mm: 1,
                default_cut_margin_pct: null,
                free_air_current_a: null,
                max_temperature_c: null,
                resistance_mohm_per_m: null,
                conductors: [],
              }))
            }
            onAdded={() => {
              setSearch("");
              setGaugeFilter("");
            }}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer, spec, color…"
        count={visible.length}
        total={library.wire_defs.length}
      >
        <select value={gaugeFilter} onChange={(e) => setGaugeFilter(e.currentTarget.value)}>
          <option value="">All gauges</option>
          {gauges.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </FilterBar>
      <DataTable id="library-wire-types" columns={WIRE_TYPES_COLUMNS}>
          {visible.map((wd) => {
            const part = partById(wd.part_id);
            if (!part) return null;
            return (
              <tr key={wd.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td><input value={wd.gauge} onChange={(e) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { gauge: e.currentTarget.value }))} /></td>
                <td><input value={wd.spec ?? ""} onChange={(e) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { spec: e.currentTarget.value || null }))} /></td>
                <td><input value={wd.color ?? ""} onChange={(e) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { color: e.currentTarget.value || null }))} /></td>
                <td className="num">
                  <NumberInput value={wd.outer_diameter_mm} positive onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { outer_diameter_mm: v }))} />
                </td>
                <td className="num">
                  <NumberInput nullable value={wd.default_cut_margin_pct} placeholder="default" onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { default_cut_margin_pct: v }))} />
                </td>
                <td className="num">
                  <NumberInput nullable value={wd.free_air_current_a} positive placeholder="—" onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { free_air_current_a: v }))} />
                </td>
                <td className="num">
                  <NumberInput nullable value={wd.max_temperature_c} positive placeholder="—" onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { max_temperature_c: v }))} />
                </td>
                <td className="num">
                  <NumberInput nullable value={wd.resistance_mohm_per_m} positive placeholder="—" onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { resistance_mohm_per_m: v }))} />
                </td>
                <td className="num">
                  <NumberInput value={Math.max(1, wd.conductors.length)} min={1} integer onCommit={(v) => setLibrary(updateSubtype<"wire_defs", WireDef>(library, "wire_defs", wd.part_id, { conductors: withConductorCount(library, wd, v) }))} />
                </td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("wire_defs", wd.part_id)} title="Delete" aria-label="Delete wire">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

export function SpliceDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");

  const visible = searchParts(library.splice_defs, search, (sd) => libraryPartText(partById(sd.part_id)));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="splice"
            library={library}
            setLibrary={setLibrary}
            make={(naming) => addPart(library, "splice", naming, "splice_defs", (partId) => ({ part_id: partId, gauge_min: null, gauge_max: null, max_wires: 2 }))}
            onAdded={() => setSearch("")}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer…"
        count={visible.length}
        total={library.splice_defs.length}
      />
      <DataTable id="library-splice-types" columns={SPLICE_TYPES_COLUMNS}>
          {visible.map((sd) => {
            const part = partById(sd.part_id);
            if (!part) return null;
            return (
              <tr key={sd.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td><input value={sd.gauge_min ?? ""} onChange={(e) => setLibrary(updateSubtype<"splice_defs", SpliceDef>(library, "splice_defs", sd.part_id, { gauge_min: e.currentTarget.value || null }))} /></td>
                <td><input value={sd.gauge_max ?? ""} onChange={(e) => setLibrary(updateSubtype<"splice_defs", SpliceDef>(library, "splice_defs", sd.part_id, { gauge_max: e.currentTarget.value || null }))} /></td>
                <td className="num">
                  <NumberInput value={sd.max_wires} min={1} integer onCommit={(v) => setLibrary(updateSubtype<"splice_defs", SpliceDef>(library, "splice_defs", sd.part_id, { max_wires: v }))} />
                </td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("splice_defs", sd.part_id)} title="Delete" aria-label="Delete splice">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

export function ComponentDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const types = Array.from(new Set(library.component_defs.map((cd) => cd.component_type).filter(Boolean))).sort();

  const visible = searchParts(library.component_defs.filter((cd) => !typeFilter || cd.component_type === typeFilter), search, (cd) => libraryPartText(partById(cd.part_id), cd.component_type, cd.value, cd.package));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="component"
            library={library}
            setLibrary={setLibrary}
            make={(naming) => addPart(library, "component", naming, "component_defs", (partId) => ({ part_id: partId, component_type: "", value: null, package: null }))}
            onAdded={() => {
              setSearch("");
              setTypeFilter("");
            }}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer, value…"
        count={visible.length}
        total={library.component_defs.length}
      >
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.currentTarget.value)}>
          <option value="">All types</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </FilterBar>
      <DataTable id="library-components" columns={COMPONENTS_COLUMNS}>
          {visible.map((cd) => {
            const part = partById(cd.part_id);
            if (!part) return null;
            return (
              <tr key={cd.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td><input value={cd.component_type} onChange={(e) => setLibrary(updateSubtype<"component_defs", ComponentDef>(library, "component_defs", cd.part_id, { component_type: e.currentTarget.value }))} /></td>
                <td><input value={cd.value ?? ""} onChange={(e) => setLibrary(updateSubtype<"component_defs", ComponentDef>(library, "component_defs", cd.part_id, { value: e.currentTarget.value || null }))} /></td>
                <td><input value={cd.package ?? ""} onChange={(e) => setLibrary(updateSubtype<"component_defs", ComponentDef>(library, "component_defs", cd.part_id, { package: e.currentTarget.value || null }))} /></td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("component_defs", cd.part_id)} title="Delete" aria-label="Delete component">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

export function CoveringDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");

  const visible = searchParts(library.covering_defs, search, (cd) => libraryPartText(partById(cd.part_id)));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="covering"
            library={library}
            setLibrary={setLibrary}
            make={(naming) =>
              addPart(library, "covering", naming, "covering_defs", (partId) => ({
                part_id: partId,
                supplied_diameter_mm: 5,
                shrunk_diameter_mm: 2.5,
                shrunk_wall_thickness_mm: 0.3,
                has_adhesive: false,
              }))
            }
            onAdded={() => setSearch("")}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer…"
        count={visible.length}
        total={library.covering_defs.length}
      />
      <DataTable id="library-coverings" columns={COVERINGS_COLUMNS}>
          {visible.map((cd) => {
            const part = partById(cd.part_id);
            if (!part) return null;
            return (
              <tr key={cd.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td className="num"><NumberInput value={cd.supplied_diameter_mm} onCommit={(v) => setLibrary(updateSubtype<"covering_defs", CoveringDef>(library, "covering_defs", cd.part_id, { supplied_diameter_mm: v }))} /></td>
                <td className="num"><NumberInput value={cd.shrunk_diameter_mm} onCommit={(v) => setLibrary(updateSubtype<"covering_defs", CoveringDef>(library, "covering_defs", cd.part_id, { shrunk_diameter_mm: v }))} /></td>
                <td className="num"><NumberInput value={cd.shrunk_wall_thickness_mm} onCommit={(v) => setLibrary(updateSubtype<"covering_defs", CoveringDef>(library, "covering_defs", cd.part_id, { shrunk_wall_thickness_mm: v }))} /></td>
                <td><input type="checkbox" checked={cd.has_adhesive} onChange={(e) => setLibrary(updateSubtype<"covering_defs", CoveringDef>(library, "covering_defs", cd.part_id, { has_adhesive: e.currentTarget.checked }))} /></td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("covering_defs", cd.part_id)} title="Delete" aria-label="Delete covering">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

/** "AMP:CE, DT:06" ↔ compatible_connectors. Formato simple de texto en vez de un editor de lista aparte. */
function matchesText(matches: AccessoryDefConnectorMatch[]): string {
  return matches.map((m) => `${m.series}:${m.shell_size}`).join(", ");
}
function parseMatchesText(text: string): AccessoryDefConnectorMatch[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [series, shell_size] = s.split(":").map((p) => p.trim());
      return { series: series ?? "", shell_size: shell_size ?? "" };
    });
}

export function AccessoryDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");

  const visible = searchParts(library.accessory_defs, search, (ad) => libraryPartText(partById(ad.part_id), matchesText(ad.compatible_connectors)));

  return (
    <section>
      <FilterBar
        add={
          <NewPart
            what="boot"
            library={library}
            setLibrary={setLibrary}
            make={(naming) =>
              addPart(library, "accessory", naming, "accessory_defs", (partId) => ({
                part_id: partId,
                orientation: "straight",
                cable_side_min_diameter_mm: 3,
                cable_side_max_diameter_mm: 8,
                leg_length_mm: 30,
                overlap_mm: 15,
                compatible_connectors: [],
              }))
            }
            onAdded={() => setSearch("")}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer, series…"
        count={visible.length}
        total={library.accessory_defs.length}
      />
      <DataTable id="library-boots" columns={BOOTS_COLUMNS}>
          {visible.map((ad) => {
            const part = partById(ad.part_id);
            if (!part) return null;
            return (
              <tr key={ad.part_id}>
                <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                <td>
                  <select value={ad.orientation} onChange={(e) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { orientation: e.currentTarget.value as AccessoryDef["orientation"] }))}>
                    <option value="straight">straight</option>
                    <option value="right_angle">right angle</option>
                  </select>
                </td>
                <td className="num"><NumberInput value={ad.cable_side_min_diameter_mm} onCommit={(v) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { cable_side_min_diameter_mm: v }))} /></td>
                <td className="num"><NumberInput value={ad.cable_side_max_diameter_mm} onCommit={(v) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { cable_side_max_diameter_mm: v }))} /></td>
                <td className="num"><NumberInput value={ad.leg_length_mm} onCommit={(v) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { leg_length_mm: v }))} /></td>
                <td className="num"><NumberInput value={ad.overlap_mm} onCommit={(v) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { overlap_mm: v }))} /></td>
                <td><input value={matchesText(ad.compatible_connectors)} onChange={(e) => setLibrary(updateSubtype<"accessory_defs", AccessoryDef>(library, "accessory_defs", ad.part_id, { compatible_connectors: parseMatchesText(e.currentTarget.value) }))} /></td>
                <td className="row-actions">
                  <button className="icon-button" onClick={() => void deletePart("accessory_defs", ad.part_id)} title="Delete" aria-label="Delete boot">
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            );
          })}
      </DataTable>
    </section>
  );
}

function blankLeg(): TMoldLeg {
  return { min_diameter_mm: 0, max_diameter_mm: 10, leg_length_mm: 30 };
}

export function TMoldDefsTab({ library, setLibrary, partById, deletePart }: TabProps) {
  const [search, setSearch] = useState("");

  function updateTd(partId: number, patch: Partial<TMoldDef>) {
    setLibrary(updateSubtype<"t_mold_defs", TMoldDef>(library, "t_mold_defs", partId, patch));
  }
  function updateLeg(td: TMoldDef, index: number, patch: Partial<TMoldLeg>) {
    updateTd(td.part_id, { legs: td.legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)) });
  }

  const visible = searchParts(library.t_mold_defs, search, (td) => libraryPartText(partById(td.part_id)));

  return (
    <section>
      <p className="hint">
        Breakout T-mold: three legs, no fixed "inlet" leg in the catalog. Legs are matched to the breakout's
        segments by diameter, largest to largest, when checking fit.
      </p>
      <FilterBar
        add={
          <NewPart
            what="T-mold"
            library={library}
            setLibrary={setLibrary}
            make={(naming) =>
              addPart(library, "accessory", naming, "t_mold_defs", (partId) => ({
                part_id: partId,
                overlap_mm: 20,
                legs: [blankLeg(), blankLeg(), blankLeg()],
              }))
            }
            onAdded={() => setSearch("")}
          />
        }
        search={search}
        setSearch={setSearch}
        placeholder="Search name, manufacturer…"
        count={visible.length}
        total={library.t_mold_defs.length}
      />
      {visible.map((td) => {
        const part = partById(td.part_id);
        if (!part) return null;
        return (
          <div key={td.part_id} className="query-result" style={{ marginBottom: "1rem" }}>
            <DataTable id="library-t-molds" columns={T_MOLD_COLUMNS}>
                <tr>
                  <PartFields part={part} onChange={(patch) => setLibrary(updatePart(library, part.id, patch))} />
                  <td className="num"><NumberInput value={td.overlap_mm} onCommit={(v) => updateTd(td.part_id, { overlap_mm: v })} /></td>
                  <td className="row-actions">
                    <button className="icon-button" onClick={() => void deletePart("t_mold_defs", td.part_id)} title="Delete" aria-label="Delete T-mold">
                      <TrashIcon />
                    </button>
                  </td>
                </tr>
            </DataTable>

            <strong>Legs</strong>
            <table className="compact-table">
              <thead><tr><th>Min Ø (mm)</th><th>Max Ø (mm)</th><th>Length (mm)</th></tr></thead>
              <tbody>
                {td.legs.map((leg, i) => (
                  <tr key={i}>
                    <td className="num"><NumberInput value={leg.min_diameter_mm} onCommit={(v) => updateLeg(td, i, { min_diameter_mm: v })} /></td>
                    <td className="num"><NumberInput value={leg.max_diameter_mm} onCommit={(v) => updateLeg(td, i, { max_diameter_mm: v })} /></td>
                    <td className="num"><NumberInput value={leg.leg_length_mm} onCommit={(v) => updateLeg(td, i, { leg_length_mm: v })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}
