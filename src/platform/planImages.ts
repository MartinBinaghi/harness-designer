import { useEffect, useState, useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * Las imágenes de los planos de autos. Viven en el archivo que las usa, aparte
 * del plano (plan_images.rs): acá se trae cada una cuando se muestra, una vez.
 * Su clave sale de su contenido, así que una ya traída no cambia.
 */

const fetched = new Map<string, Promise<string | null>>();

/** Cuántas imágenes se sumaron: una que faltaba y se volvió a cargar aparece donde ya se la mostraba. */
let added = 0;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Suma una imagen (data URL); devuelve su clave. Se guarda con el archivo que la use. */
export async function addPlanImage(data: string): Promise<string> {
  const id = await invoke<string>("add_plan_image", { data });
  fetched.set(id, Promise.resolve(data));
  added += 1;
  listeners.forEach((listener) => listener());
  return id;
}

/** La imagen (data URL); null si el archivo no la trae; undefined mientras se busca. */
export function usePlanImage(id: string | undefined): string | null | undefined {
  const version = useSyncExternalStore(subscribe, () => added);
  const [found, setFound] = useState<{ id: string; data: string | null }>();
  useEffect(() => {
    if (!id) return;
    let pending = fetched.get(id);
    if (!pending) {
      pending = invoke<string | null>("plan_image", { id }).catch(() => null);
      fetched.set(id, pending);
      // Lo que no se encontró se vuelve a buscar la próxima vez.
      void pending.then((data) => data === null && fetched.delete(id));
    }
    let cancelled = false;
    void pending.then((data) => !cancelled && setFound({ id, data }));
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  return found && found.id === id ? found.data : undefined;
}
