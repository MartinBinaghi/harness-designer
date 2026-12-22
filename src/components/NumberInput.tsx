import { useEffect, useRef } from "react";
import { readNumber, type NumberRules } from "../logic/numberField";

/**
 * El único campo numérico del programa. Confirma al salir o con Enter (un solo
 * paso de deshacer) y Esc vuelve al valor guardado; lo que no sirve (vacío donde
 * no va, un negativo) no se guarda y el campo vuelve a lo que tenía.
 *
 * No se guarda con cada tecla, a propósito: a mitad de camino ("1.") el navegador
 * todavía no tiene un número, se guardaba un 0 y el resto se escribía detrás
 * ("1.05" quedaba en 5).
 */
export type NumberInputProps = Omit<NumberRules, "nullable"> & {
  placeholder?: string;
  title?: string;
  className?: string;
  width?: string;
  "aria-label"?: string;
} & ({ nullable: true; value: number | null; onCommit: (value: number | null) => void } | { nullable?: false; value: number; onCommit: (value: number) => void });

const textOf = (value: number | null) => (value === null ? "" : String(value));

export function NumberInput(props: NumberInputProps) {
  const { value, min = 0, max, placeholder, title, className, width } = props;
  const input = useRef<HTMLInputElement>(null);
  // El valor cambió por otro lado (deshacer, otra pantalla): se muestra el nuevo.
  useEffect(() => {
    if (input.current) input.current.value = textOf(value);
  }, [value]);

  function commit(el: HTMLInputElement) {
    // Con algo que no es un número, `value` viene vacío: no es lo mismo que haberlo borrado.
    const next = el.validity.badInput ? undefined : readNumber(el.value, props);
    if (next === undefined || next === value) el.value = textOf(value);
    else if (props.nullable) props.onCommit(next);
    else if (next !== null) props.onCommit(next);
  }
  return (
    <input
      ref={input}
      type="number"
      step="any"
      min={min}
      max={max}
      className={className}
      style={width ? { width } : undefined}
      defaultValue={textOf(value)}
      placeholder={placeholder}
      title={title}
      aria-label={props["aria-label"]}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit(e.currentTarget);
        if (e.key === "Escape") e.currentTarget.value = textOf(value);
      }}
    />
  );
}
