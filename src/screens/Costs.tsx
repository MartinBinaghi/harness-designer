import { useState, type ReactNode } from "react";
import type { ProjectData, Selection } from "../model/project";
import { partNameAndNumber, type Library } from "../model/library";
import type { CostReport } from "../model/calc";
import { useBreakoutNumbers } from "../components/BreakoutNumbers";
import { DataTable, type Column } from "../components/DataTable";
import { endLabel } from "../logic/projectEdit";
import { connectorName, spliceName } from "../logic/names";
import { nodeName, segmentName } from "../logic/nodeLabels";

/**
 * Lo que calcula el núcleo sobre el arnés (`calc_results`): materiales y costo,
 * largos de corte, termos, boots y calibres de los splices. Una pestaña por
 * tema: todo seguido eran ocho tablas, con el costo total al final de todo.
 */

const TABS = ["Materials", "Cut list", "Heat-shrink", "Boots and molds", "Splices"] as const;
type Tab = (typeof TABS)[number];

const BOM_COLUMNS: Column[] = [
  { id: "category", label: "Category", width: 96 },
  { id: "part", label: "Part", width: 190, min: 130, grow: 2 },
  { id: "number", label: "Part number", width: 150, min: 110, grow: 1 },
  { id: "needed", label: "Needed", width: 76, numeric: true },
  { id: "spare", label: "Spare", width: 66, numeric: true },
  { id: "unit", label: "Unit", width: 64 },
  { id: "buy", label: "To buy", width: 74, numeric: true, title: "Rounded up to full packs" },
  { id: "price", label: "Unit price", width: 92, numeric: true, title: "USD" },
  { id: "subtotal", label: "Subtotal", width: 92, numeric: true, title: "USD" },
  { id: "date", label: "Price date", width: 98 },
];
const CUT_COLUMNS: Column[] = [
  { id: "id", label: "ID", width: 70 },
  { id: "name", label: "Name", width: 140, min: 100, grow: 2 },
  { id: "from", label: "From", width: 150, min: 110, grow: 2 },
  { id: "to", label: "To", width: 150, min: 110, grow: 2 },
  { id: "twist", label: "With twist", width: 96, numeric: true, title: "Length of the route with the twist (mm)" },
  { id: "margin", label: "Margin", width: 84, numeric: true },
  { id: "min", label: "Min. margin", width: 100, numeric: true, title: "The least margin its twist needs" },
  { id: "cut", label: "Cut (mm)", width: 88, numeric: true },
];
const DIAMETER_COLUMNS: Column[] = [
  { id: "segment", label: "Segment", width: 210, min: 140, grow: 2 },
  { id: "bundle", label: "Bundle Ø", width: 86, numeric: true, title: "mm" },
  { id: "final", label: "Final Ø", width: 80, numeric: true, title: "mm, with its covering" },
  { id: "suggested", label: "Suggested covering", width: 200, min: 140, grow: 1 },
  { id: "alternatives", label: "Alternatives", width: 240, min: 120, grow: 3 },
];
const COVERING_COLUMNS: Column[] = [
  { id: "segment", label: "Segment", width: 210, min: 140, grow: 2 },
  { id: "part", label: "Heat-shrink", width: 230, min: 150, grow: 2 },
  { id: "length", label: "Segment (mm)", width: 112, numeric: true },
  { id: "legs", label: "− Legs", width: 76, numeric: true, title: "What the boots and T-molds at its ends cover (mm)" },
  { id: "overlap", label: "+ Overlap", width: 86, numeric: true, title: "How much it goes over each of them (mm)" },
  { id: "cut", label: "Cut (mm)", width: 88, numeric: true },
];
const BOOT_COLUMNS: Column[] = [
  { id: "where", label: "Where", width: 200, min: 130, grow: 1 },
  { id: "suggested", label: "Suggested", width: 230, min: 150, grow: 2 },
  { id: "fit", label: "Goes over", width: 260, min: 140, grow: 2, title: "The segments it holds" },
  { id: "alternatives", label: "Alternatives", width: 220, min: 120, grow: 2 },
];
const GAUGE_COLUMNS: Column[] = [
  { id: "splice", label: "Splice", width: 200, min: 130, grow: 1 },
  { id: "section", label: "Combined (mm²)", width: 126, numeric: true },
  { id: "suggested", label: "Suggested gauge", width: 170, min: 130, grow: 1 },
  { id: "alternatives", label: "Alternatives", width: 260, min: 120, grow: 3 },
];

interface Props {
  project: ProjectData | null;
  library: Library;
  selection: Selection;
  onSelect: (s: Selection) => void;
  /** Costos de la revisión actual (se recalculan solos), o null mientras se calculan. */
  report: CostReport | null;
}

const usd = (value: number | null) => (value === null ? "—" : `$${value.toFixed(2)}`);

export default function Costs({ project, library, selection, onSelect, report }: Props) {
  const [tab, setTab] = useState<Tab>("Materials");
  const numbers = useBreakoutNumbers();
  if (!project) return <p>Open or load a project first (Topology tab).</p>;
  if (!report) return <p className="status">Computing…</p>;

  return (
    <>
      <nav className="tabs sub-tabs" aria-label="Costs">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} disabled={t === tab}>{t}</button>
        ))}
      </nav>
      {tab === "Materials" && <Materials project={project} report={report} />}
      {tab === "Cut list" && <CutList project={project} report={report} selection={selection} onSelect={onSelect} />}
      {tab === "Heat-shrink" && <HeatShrink project={project} library={library} report={report} numbers={numbers} />}
      {tab === "Boots and molds" && <BootsAndMolds project={project} library={library} report={report} numbers={numbers} />}
      {tab === "Splices" && <SpliceGauges project={project} report={report} />}
    </>
  );
}

function Materials({ project, report }: { project: ProjectData; report: CostReport }) {
  const { materials_usd, labor_usd, markup_usd, total_usd } = report.cost_summary;
  const amount = (row: CostReport["bom"][number], value: number) => value.toFixed(row.unit === "meter" ? 2 : 0);
  const unpriced = report.bom.filter((row) => row.unit_price_usd === null).length;
  return (
    <section>
      <dl className="cost-summary">
        <div><dt>Materials</dt><dd>{usd(materials_usd)}</dd></div>
        <div><dt>Labor</dt><dd>{usd(labor_usd)}</dd></div>
        <div><dt>Markup</dt><dd>{usd(markup_usd)}</dd></div>
        <div className="cost-total"><dt>Total</dt><dd>{usd(total_usd)}</dd></div>
      </dl>
      {unpriced > 0 && <p className="diagram-notice">{unpriced} of {report.bom.length} parts have no price in the library: the total is missing them.</p>}
      <p className="hint hint-line">
        Subtotals on {project.project.cost_on_purchased ? "what is bought (full packs)" : "what is used, spare included"}. Spare per category, labor and markup: click the harness name in the tree.
      </p>
      <DataTable id="bom" columns={BOM_COLUMNS}>
        {report.bom.map((row) => (
          <tr key={row.library_part_id}>
            <td>{row.category}</td>
            <td>{row.part_name}</td>
            <td>{row.part_number ?? "—"}</td>
            <td className="num">{amount(row, row.quantity_needed)}</td>
            <td className="num">{row.spare ? amount(row, row.spare) : "—"}</td>
            <td>{row.unit}</td>
            <td className="num">{amount(row, row.quantity_to_buy)}</td>
            <td className="num">{usd(row.unit_price_usd)}</td>
            <td className="num">{usd(row.subtotal_usd)}</td>
            <td>{row.price_date ?? "—"}</td>
          </tr>
        ))}
      </DataTable>
    </section>
  );
}

function CutList({ project, report, selection, onSelect }: { project: ProjectData; report: CostReport; selection: Selection; onSelect: (s: Selection) => void }) {
  const wires = new Map(project.wire_instances.map((w) => [w.id, w]));
  return (
    <section>
      <p className="hint hint-line">{report.cut_list.length} wires. To cut them on the bench, print the cut list (Print).</p>
      <DataTable id="cut-list" columns={CUT_COLUMNS}>
        {report.cut_list.map((cut) => {
          const wire = wires.get(cut.wire_id);
          const belowMinimum = cut.margin_pct < cut.twist_min_margin_pct;
          return (
            <tr key={cut.wire_id} className={`selectable-row${selection?.kind === "wire" && selection.id === cut.wire_id ? " selected-row" : ""}`} onClick={() => onSelect({ kind: "wire", id: cut.wire_id })}>
              <td className="mono">{wire?.short_id ?? `#${cut.wire_id}`}</td>
              <td>{wire?.specific_name}</td>
              <td>{wire && endLabel(project, wire.end_a)}</td>
              <td>{wire && endLabel(project, wire.end_b)}</td>
              <td className="num">{cut.length_with_twist_mm.toFixed(0)}</td>
              <td className={belowMinimum ? "num over-limit" : "num"}>{cut.manual ? "by hand" : `${cut.margin_pct.toFixed(1)}%`}</td>
              <td className="num">{cut.twist_min_margin_pct.toFixed(1)}%</td>
              <td className="num">{cut.cut_length_mm.toFixed(0)}</td>
            </tr>
          );
        })}
      </DataTable>
    </section>
  );
}

/** La primera que sirve, y las demás. */
function Options({ library, options, between }: { library: Library; options: { library_part_id: number; fits: boolean }[]; between?: ReactNode }) {
  const [suggested, ...others] = options.filter((o) => o.fits);
  return (
    <>
      <td className={suggested ? undefined : "over-limit"}>{suggested ? partNameAndNumber(library, suggested.library_part_id) : "none in library fits"}</td>
      {between}
      <td>{others.map((o) => partNameAndNumber(library, o.library_part_id)).join(", ") || "—"}</td>
    </>
  );
}

interface PartsProps {
  project: ProjectData;
  library: Library;
  report: CostReport;
  numbers?: Map<number, number>;
}

function HeatShrink({ project, library, report, numbers }: PartsProps) {
  return (
    <>
      <section>
        <h3>Cut per segment</h3>
        {report.covering_cuts.length === 0 && <p className="hint">No segment has wires yet.</p>}
        <DataTable id="covering-cuts" columns={COVERING_COLUMNS}>
          {report.covering_cuts.map((c) => (
            <tr key={c.segment_id}>
              <td>{segmentName(project, c.segment_id, numbers)}</td>
              <td className={c.library_part_id === null ? "over-limit" : undefined}>
                {c.library_part_id === null ? "none in library fits" : `${partNameAndNumber(library, c.library_part_id)}${c.suggested ? " (suggested)" : ""}`}
              </td>
              <td className="num">{c.segment_length_mm.toFixed(0)}</td>
              <td className="num">{c.legs_mm.toFixed(0)}</td>
              <td className="num">{c.overlap_mm.toFixed(0)}</td>
              <td className="num">{c.cut_length_mm.toFixed(0)}</td>
            </tr>
          ))}
        </DataTable>
      </section>
      <section>
        <h3>Diameters and what fits</h3>
        <DataTable id="diameters" columns={DIAMETER_COLUMNS}>
          {report.segment_diameters.map((s) => (
            <tr key={s.segment_id}>
              <td>{segmentName(project, s.segment_id, numbers)}</td>
              <td className="num">{s.bundle_diameter_mm.toFixed(2)}</td>
              <td className="num">{s.final_diameter_mm.toFixed(2)}</td>
              <Options library={library} options={s.covering_options} />
            </tr>
          ))}
        </DataTable>
      </section>
    </>
  );
}

function BootsAndMolds({ project, library, report, numbers }: PartsProps) {
  /** Un breakout con boot recto; el resto de los que llegan acá llevan molde en T. */
  const isBoot = (b: { node_id: number }) => project.nodes.find((n) => n.id === b.node_id)?.termination === "boot_straight";
  const boots = report.breakout_terminations.filter(isBoot);
  const molds = report.breakout_terminations.filter((b) => !isBoot(b));
  if (report.connector_terminations.length + report.breakout_terminations.length === 0) {
    return <p className="hint">No connector or breakout has a boot or a T-mold: set it in its termination (Connectors, Topology).</p>;
  }
  return (
    <>
      {report.connector_terminations.length > 0 && (
        <section>
          <h3>Connector boots</h3>
          <DataTable id="connector-boots" columns={BOOT_COLUMNS.filter((c) => c.id !== "fit")}>
            {report.connector_terminations.map((c) => {
              const connector = project.connector_instances.find((x) => x.id === c.connector_instance_id);
              return (
                <tr key={c.connector_instance_id}>
                  <td>{connector ? connectorName(connector) : `#${c.connector_instance_id}`}</td>
                  <Options library={library} options={c.boot_options} />
                </tr>
              );
            })}
          </DataTable>
        </section>
      )}
      {boots.length > 0 && (
        <section>
          <h3>Breakout boots</h3>
          <DataTable id="breakout-boots" columns={BOOT_COLUMNS}>
            {boots.map((b) => {
              const segments = project.nodes.find((n) => n.id === b.node_id)?.termination_segment_ids ?? [];
              return (
                <tr key={b.node_id}>
                  <td>{nodeName(project, b.node_id, numbers)}</td>
                  <Options library={library} options={b.boot_options} between={<td>{segments.map((id) => segmentName(project, id, numbers)).join(", ") || "not chosen"}</td>} />
                </tr>
              );
            })}
          </DataTable>
        </section>
      )}
      {molds.length > 0 && (
        <section>
          <h3>Breakout T-molds</h3>
          <DataTable id="breakout-molds" columns={BOOT_COLUMNS}>
            {molds.map((b) => (
              <tr key={b.node_id}>
                <td>{nodeName(project, b.node_id, numbers)}</td>
                <Options
                  library={library}
                  options={b.t_mold_options}
                  between={<td>{b.t_mold_options.find((t) => t.fits)?.leg_fits.map((leg) => `${segmentName(project, leg.segment_id, numbers)} Ø${leg.diameter_mm.toFixed(2)}`).join(", ") ?? "—"}</td>}
                />
              </tr>
            ))}
          </DataTable>
        </section>
      )}
    </>
  );
}

function SpliceGauges({ project, report }: { project: ProjectData; report: CostReport }) {
  if (report.splice_output_gauges.length === 0) return <p className="hint">The harness has no splices with wires.</p>;
  return (
    <section>
      <p className="hint hint-line">The section of the wires that go into each splice, added up, and the finest gauge in the library that covers it.</p>
      <DataTable id="splice-gauges" columns={GAUGE_COLUMNS}>
        {report.splice_output_gauges.map((s) => {
          const splice = project.splice_instances.find((x) => x.id === s.splice_instance_id);
          const [suggested, ...others] = s.options.filter((o) => o.fits);
          return (
            <tr key={s.splice_instance_id}>
              <td>{splice ? spliceName(splice) : `#${s.splice_instance_id}`}</td>
              <td className="num">{s.combined_mm2.toFixed(2)}</td>
              <td className={suggested ? undefined : "over-limit"}>{suggested?.gauge ?? "no gauge in the library covers it"}</td>
              <td>{others.map((o) => o.gauge).join(", ") || "—"}</td>
            </tr>
          );
        })}
      </DataTable>
    </section>
  );
}
