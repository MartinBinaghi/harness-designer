import { useRef } from "react";

/**
 * El borde que se arrastra para cambiar un ancho: de una columna (DataTable) o de
 * un panel (SidePanel). `onStart` devuelve qué hacer con lo que se corrió el
 * mouse desde el comienzo.
 */
export function ResizeHandle({ className, title, onStart, onDoubleClick }: {
  className?: string;
  title: string;
  onStart: () => (dx: number) => void;
  onDoubleClick: () => void;
}) {
  const drag = useRef<{ x: number; move: (dx: number) => void } | null>(null);
  return (
    <span
      className={`resize-handle ${className ?? ""}`}
      title={title}
      aria-hidden
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // que no seleccione texto
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, move: onStart() };
      }}
      onPointerMove={(e) => drag.current?.move(e.clientX - drag.current.x)}
      onLostPointerCapture={() => (drag.current = null)}
      onDoubleClick={onDoubleClick}
      onClick={(e) => e.stopPropagation()}
    />
  );
}
