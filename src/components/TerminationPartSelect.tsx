import type { ConnectorInstance } from "../model/project";
import type { Library } from "../model/library";
import { PartSelect } from "./PartSelect";

/** Lo que se elige según la terminación del conector: cómo se llama y entre qué partes. Null si no lleva ninguna. */
export function terminationPart(library: Library, { termination, termination_library_part_id: chosen }: ConnectorInstance): { label: string; defs: { part_id: number }[] } | null {
  if (termination === "boot_straight" || termination === "boot_90") {
    const orientation = termination === "boot_90" ? "right_angle" : "straight";
    return { label: "Boot", defs: library.accessory_defs.filter((a) => a.orientation === orientation || a.part_id === chosen) };
  }
  if (termination === "adhesive_heatshrink") return { label: "Covering", defs: library.covering_defs.filter((c) => c.has_adhesive || c.part_id === chosen) };
  return null;
}

/** El boot o el termo con adhesivo de un conector: solo los de su terminación (uno recto no sirve para una a 90°). */
export function TerminationPartSelect({ library, connector, onChange, className }: {
  library: Library;
  connector: ConnectorInstance;
  onChange: (partId: number | null) => void;
  className?: string;
}) {
  const part = terminationPart(library, connector);
  return part && <PartSelect className={className} library={library} defs={part.defs} value={connector.termination_library_part_id} empty="—" onChange={onChange} />;
}
