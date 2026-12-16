import { useEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "./icons";

/** Ventana encima del programa, con su título y sus botones abajo. Se cierra con la ×, Esc o un clic afuera. */
export function Dialog({ title, wide, onClose, foot, children }: { title: string; wide?: boolean; onClose: () => void; foot: ReactNode; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  // Solo cierra un clic que empieza y termina afuera: seleccionar texto
  // arrastrando hasta el borde de la ventana no la cierra.
  const pressedOutside = useRef(false);
  return (
    <dialog
      ref={dialog}
      className={wide ? "dialog dialog-wide" : "dialog"}
      aria-label={title}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onMouseDown={(e) => (pressedOutside.current = e.target === e.currentTarget)}
      onClick={(e) => pressedOutside.current && e.target === e.currentTarget && onClose()}
    >
      <div className="dialog-frame">
        <div className="dialog-head">
          <span>{title}</span>
          <button className="dialog-close" onClick={onClose} title="Close (Esc)" aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        <div className="dialog-foot">{foot}</div>
      </div>
    </dialog>
  );
}
