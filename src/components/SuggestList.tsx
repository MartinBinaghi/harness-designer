import { useEffect } from "react";

export interface Suggestion {
  key: string;
  label: string;
  /** Más tenue, después del nombre (el número de parte). */
  detail?: string;
  /** Una muestra de color adelante (un fondo CSS). */
  swatch?: string;
  /** Elegirlo no termina: muestra lo que tiene adentro (las vías de un conector). */
  opens?: boolean;
  /** Título que se muestra cuando cambia de un renglón al siguiente. */
  group?: string;
}

/**
 * La lista que se despliega debajo de un campo (o arriba, o hacia la izquierda, si no entra)
 * para elegir con un clic o con las flechas. Fija a la ventana: una tabla con
 * scroll recortaría lo que se sale de ella. La usan "Goes to" y el selector de partes.
 */
export function SuggestList({ input, items, active, onPick, onClose }: {
  input: HTMLInputElement;
  items: Suggestion[];
  active: number;
  onPick: (index: number) => void;
  /** Se desplazó lo que hay detrás: la lista quedaría suelta, lejos de su campo. */
  onClose: () => void;
}) {
  useEffect(() => {
    const onScroll = (e: Event) => {
      if (e.target !== input && e.target instanceof Node && e.target.contains(input)) onClose();
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, [input, onClose]);

  const box = input.getBoundingClientRect();
  const below = window.innerHeight - box.bottom;
  const above = below < 200 && box.top > below;
  // En el Inspector, contra el borde derecho de la ventana: crece hacia la izquierda.
  const toLeft = box.left > window.innerWidth / 2;
  return (
    <ul
      className="suggest-list"
      role="listbox"
      style={{
        ...(toLeft ? { right: window.innerWidth - box.right } : { left: box.left }),
        minWidth: box.width,
        maxWidth: Math.round(toLeft ? box.right : window.innerWidth - box.left) - 8,
        maxHeight: `min(20rem, ${Math.round(above ? box.top : below) - 10}px)`,
        ...(above ? { bottom: window.innerHeight - box.top + 2 } : { top: box.bottom + 2 }),
      }}
      // Que el clic no le saque el foco al campo, ni lo active de nuevo si está dentro de un <label>.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.preventDefault()}
    >
      {items.map((item, i) => [
        item.group && item.group !== items[i - 1]?.group && (
          <li key={`group-${item.key}`} role="presentation" className="suggest-group">{item.group}</li>
        ),
        <li
          key={item.key}
          role="option"
          aria-selected={i === active}
          className={i === active ? "active" : undefined}
          ref={i === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
          onClick={() => onPick(i)}
        >
          <span className="suggest-label">
            {item.swatch && <span className="swatch" style={{ background: item.swatch }} />}
            {item.label}
          </span>
          {item.detail && <span className="suggest-detail">{item.detail}</span>}
        </li>,
      ])}
    </ul>
  );
}
