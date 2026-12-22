import { useCallback, useSyncExternalStore } from "react";
import type { ChosenWidths } from "../logic/columnWidths";

/**
 * Los anchos que eligió el usuario (columnas de cada tabla, paneles laterales),
 * recordados en esta computadora. Son de la pantalla y no del arnés: no viajan en
 * su archivo ni entran en deshacer. La misma tabla en dos lugares (el pinout de
 * Connectors y el del diagrama) comparte los suyos.
 */
const KEY = "widths";
const NONE: ChosenWidths = {};
const listeners = new Set<() => void>();

function read(): Record<string, ChosenWidths> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).map(([id, widths]) => [id, Object.fromEntries(Object.entries((widths ?? {}) as object).filter(([, px]) => Number.isFinite(px) && px > 0))]),
    );
  } catch {
    return {}; // ilegible: se arranca con los anchos por defecto
  }
}
let all = read();

export function useSavedWidths(id: string): [ChosenWidths, (next: ChosenWidths) => void] {
  const widths = useSyncExternalStore(
    useCallback((onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    }, []),
    () => all[id] ?? NONE,
  );
  const save = useCallback(
    (next: ChosenWidths) => {
      const { [id]: _, ...others } = all;
      all = Object.keys(next).length > 0 ? { ...others, [id]: next } : others;
      localStorage.setItem(KEY, JSON.stringify(all));
      listeners.forEach((notify) => notify());
    },
    [id],
  );
  return [widths, save];
}
