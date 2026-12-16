import { useState } from "react";
import { CarPlanDialog, planSize } from "../../components/CarPlanDialog";
import { TrashIcon } from "../../components/icons";
import { addCarPlan } from "../../logic/libraryEdit";
import type { Library } from "../../model/library";
import type { CarPlan, Plan } from "../../model/plan";
import { usePlanImage } from "../../platform/planImages";

/** Planos de autos vistos desde arriba, para poner un arnés encima (Diagram, "On the car"). */
export function CarPlansTab({ library, setLibrary }: { library: Library; setLibrary: (l: Library) => void }) {
  const [open, setOpen] = useState<CarPlan | "new" | null>(null);
  const change = (id: number, plan: Plan) => setLibrary({ ...library, car_plans: library.car_plans.map((c) => (c.id === id ? { id, plan } : c)) });
  return (
    <section>
      <p className="hint">
        Cars seen from above, to place a harness on them in Diagram. Choosing one copies it into the harness file: changing or deleting it here
        doesn't change the harnesses that already have it.
      </p>
      <p><button className="button-primary" onClick={() => setOpen("new")}>+ Load a car plan</button></p>
      {library.car_plans.length > 0 && (
        <table className="car-plans">
          <thead>
            <tr><th>Plan</th><th>Name</th><th>Covers</th><th></th></tr>
          </thead>
          <tbody>
            {library.car_plans.map((car) => (
              <tr key={car.id}>
                <td><Thumbnail image={car.plan.image} /></td>
                <td><input value={car.plan.name} onChange={(e) => change(car.id, { ...car.plan, name: e.currentTarget.value })} aria-label="Name" /></td>
                <td>{planSize(car.plan)} <button className="link-button" onClick={() => setOpen(car)}>Change scale…</button></td>
                <td>
                  <button className="icon-button" onClick={() => setLibrary({ ...library, car_plans: library.car_plans.filter((c) => c.id !== car.id) })} title="Delete" aria-label={`Delete ${car.plan.name}`}>
                    <TrashIcon />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open !== null && (
        <CarPlanDialog
          plan={open === "new" ? undefined : open.plan}
          onSave={(plan) => (open === "new" ? setLibrary(addCarPlan(library, plan)) : change(open.id, plan))}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

function Thumbnail({ image }: { image: string }) {
  const src = usePlanImage(image);
  return src ? <img src={src} alt="" /> : <span className="hint">{src === undefined ? "…" : "no image"}</span>;
}
