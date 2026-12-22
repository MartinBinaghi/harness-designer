import { useRef, type ReactNode } from "react";
import { useSavedWidths } from "../platform/savedWidths";
import { ResizeHandle } from "./ResizeHandle";

/** Un panel al costado (el árbol, el Inspector, la lista de conectores) que se ensancha arrastrando su borde. */
export function SidePanel({ id, side, width, min, max, className, children }: {
  id: string;
  /** De qué lado de la pantalla está: el borde que se arrastra es el otro. */
  side: "left" | "right";
  width: number;
  min: number;
  max: number;
  className?: string;
  children: ReactNode;
}) {
  const [saved, save] = useSavedWidths("panels");
  const panel = useRef<HTMLElement>(null);
  const { [id]: chosen, ...others } = saved;
  return (
    <aside ref={panel} className={`side-panel side-panel-${side} ${className ?? ""}`} style={{ width: Math.min(max, Math.max(min, chosen ?? width)) }}>
      {children}
      <ResizeHandle
        className="side-panel-handle"
        title="Drag to change the width; double-click for the original one"
        onStart={() => {
          const from = panel.current!.offsetWidth;
          return (dx) => save({ ...others, [id]: Math.min(max, Math.max(min, Math.round(from + (side === "left" ? dx : -dx)))) });
        }}
        onDoubleClick={() => save(others)}
      />
    </aside>
  );
}
