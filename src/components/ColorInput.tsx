import { useCallback } from "react";
import { swatchBackground, wireColorNames } from "../logic/sheets";
import type { ProjectData } from "../model/project";
import { SuggestInput } from "./SuggestInput";

/** El color de un cable: su muestra y el texto, con los colores de siempre y los del arnés para elegir. */
export function ColorInput({ project, color, onChange, className }: { project: ProjectData; color: string | null; onChange: (color: string | null) => void; className?: string }) {
  const suggest = useCallback(
    (text: string, untouched: boolean) => {
      const names = wireColorNames(project);
      const query = untouched ? "" : text.trim().toLowerCase();
      return names.filter((name) => name.includes(query)).map((name) => ({ key: name, label: name, swatch: swatchBackground(name) }));
    },
    [project],
  );
  return (
    <span className="color-input">
      <span className="swatch" style={{ background: swatchBackground(color) }} title={color ?? "no color set"} />
      <SuggestInput value={color ?? ""} suggest={suggest} label="Color" placeholder="—" className={className} onCommit={(text) => onChange(text || null)} />
    </span>
  );
}
