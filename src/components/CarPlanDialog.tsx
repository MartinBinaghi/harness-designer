import { useState, type CSSProperties } from "react";
import type { XY } from "../logic/diagramPath";
import type { Plan } from "../model/plan";
import { readPlanFile, type PlanFile } from "../platform/planFile";
import { addPlanImage, usePlanImage } from "../platform/planImages";
import { Dialog } from "./Dialog";

const meters = (mm: number) => `${(mm / 1000).toFixed(2)} m`;
export const planSize = ({ width_mm, height_mm }: Pick<Plan, "width_mm" | "height_mm">) => `${meters(width_mm)} × ${meters(height_mm)}`;

/**
 * Cargar el plano de un auto, o corregir la escala de uno cargado (`plan`):
 * elegir el archivo, ponerle nombre y decir cuánto mide. La medida sale de la
 * escala del dibujo (en un PDF se sabe el tamaño de la hoja) o de marcar dos
 * puntos cuya distancia se conoce.
 */
export function CarPlanDialog({ plan, onSave, onClose }: { plan?: Plan; onSave: (plan: Plan) => void; onClose: () => void }) {
  const [file, setFile] = useState<PlanFile | null>(null);
  const [name, setName] = useState(plan?.name ?? "");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState("");
  const [points, setPoints] = useState<XY[]>([]);
  const [distance, setDistance] = useState("");
  const saved = usePlanImage(plan?.image);
  const image = file?.data ?? saved;
  // De la imagen guardada solo importa la proporción: se marca sobre ella en unidades de su ancho real.
  const size = file ? { w: file.width, h: file.height } : plan ? { w: plan.width_mm, h: plan.height_mm } : null;

  async function load(chosen: File | undefined) {
    if (!chosen) return;
    setReading(true);
    setError(null);
    try {
      const read = await readPlanFile(chosen);
      setFile(read);
      setPoints([]);
      setScale(read.scale ? String(read.scale) : "");
      setName((n) => n || chosen.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      setError(`Couldn't read ${chosen.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    setReading(false);
  }

  const number = (text: string) => Number(text.replace(",", "."));
  const apart = points.length === 2 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
  // Los dos puntos mandan sobre la escala: son una medida del auto de verdad.
  const mmPerUnit =
    apart > 0 && number(distance) > 0
      ? number(distance) / apart
      : file?.paperWidthMm && number(scale) > 0
        ? (file.paperWidthMm * number(scale)) / file.width
        : !file && plan
          ? 1
          : null;
  const real = size && mmPerUnit ? { width_mm: size.w * mmPerUnit, height_mm: size.h * mmPerUnit } : null;
  const ready = real !== null && name.trim() !== "" && !!image;

  async function save() {
    if (!real || !image) return;
    try {
      onSave({ name: name.trim(), image: file || !plan ? await addPlanImage(image) : plan.image, width_mm: Math.round(real.width_mm), height_mm: Math.round(real.height_mm) });
      onClose();
    } catch (e) {
      setError(`Couldn't save the plan: ${String(e)}`);
    }
  }

  const mark = size ? Math.max(size.w, size.h) / 160 : 0;
  return (
    <Dialog
      title={plan ? `${plan.name} · scale` : "Load a car plan"}
      wide
      onClose={onClose}
      foot={
        <>
          {error && <span className="diagram-notice" role="alert">{error}</span>}
          <span style={{ flex: 1 }} />
          <button onClick={onClose}>Cancel</button>
          <button className="button-primary" disabled={!ready} onClick={() => void save()}>{plan ? "Save scale" : "Save plan"}</button>
        </>
      }
    >
      <div className="car-plan-form">
        <div className="dialog-form">
          <label className="button-like">
            {reading ? "Reading…" : image ? "Choose another file…" : "Choose a file…"}
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              hidden
              disabled={reading}
              onChange={(e) => {
                void load(e.currentTarget.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
          </label>
          {!image && <p className="car-plan-note">A drawing or photo of the car seen from above: PDF (first page), PNG or JPG.</p>}
          {image && (
            <>
              <label>
                Name
                <input value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="e.g. Corolla Cross TC2000" />
              </label>
              {file?.paperWidthMm && (
                <label>
                  Scale of the drawing
                  <span className="car-plan-scale">1 : <input inputMode="decimal" value={scale} onChange={(e) => setScale(e.currentTarget.value)} placeholder="e.g. 10" /></span>
                </label>
              )}
              <p className="car-plan-note">
                {file?.paperWidthMm ? "Or measure it: click" : "Click"} two points on the drawing that you know how far apart they are on the car
                {points.length === 0 ? "." : points.length === 1 ? " — now the second one." : ":"}
              </p>
              {points.length === 2 && (
                <label>
                  Between the two points
                  <span className="car-plan-scale"><input autoFocus inputMode="decimal" value={distance} onChange={(e) => setDistance(e.currentTarget.value)} placeholder="e.g. 2640" /> mm</span>
                </label>
              )}
              <p className="car-plan-size" role="status">{real ? `The whole drawing covers ${planSize(real)}` : "The scale is still missing"}</p>
            </>
          )}
        </div>
        {image && size && (
          <div className="car-plan-preview" style={{ "--ratio": size.w / size.h } as CSSProperties}>
            <img src={image} alt="" draggable={false} />
            <svg
              viewBox={`0 0 ${size.w} ${size.h}`}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                const point = { x: ((e.clientX - box.left) / box.width) * size.w, y: ((e.clientY - box.top) / box.height) * size.h };
                setPoints((list) => (list.length === 2 ? [point] : [...list, point]));
              }}
            >
              {points.length === 2 && <line x1={points[0].x} y1={points[0].y} x2={points[1].x} y2={points[1].y} />}
              {points.map((p, i) => <path key={i} d={`M${p.x - mark} ${p.y}h${2 * mark}M${p.x} ${p.y - mark}v${2 * mark}`} />)}
            </svg>
          </div>
        )}
      </div>
    </Dialog>
  );
}
