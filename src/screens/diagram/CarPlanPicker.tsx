import { useState } from "react";
import { CarPlanDialog, planSize } from "../../components/CarPlanDialog";
import { setPlan } from "../../logic/carView";
import { addCarPlan } from "../../logic/libraryEdit";
import type { Library } from "../../model/library";
import type { Plan } from "../../model/plan";
import type { ProjectData } from "../../model/project";
import { usePlanImage } from "../../platform/planImages";

interface Props {
  project: ProjectData;
  setProject: (p: ProjectData) => void;
  library: Library;
  setLibrary: (l: Library) => void;
}

const same = (a: Plan, b: Plan) => a.name === b.name && a.image === b.image && a.width_mm === b.width_mm;

/** Carga un plano nuevo: queda en la biblioteca, para otros arneses del mismo auto, y elegido en este. */
function useLoadPlan({ project, setProject, library, setLibrary }: Props) {
  const [open, setOpen] = useState(false);
  const dialog = open && (
    <CarPlanDialog
      onSave={(plan) => {
        setLibrary(addCarPlan(library, plan));
        setProject(setPlan(project, plan));
      }}
      onClose={() => setOpen(false)}
    />
  );
  return { openDialog: () => setOpen(true), dialog };
}

/** Qué plano se ve, en la barra del diagrama. */
export function CarPlanSelect(props: Props) {
  const { project, setProject, library } = props;
  const { openDialog, dialog } = useLoadPlan(props);
  const plan = project.project.car_view.plan;
  const inLibrary = library.car_plans.find((c) => plan && same(c.plan, plan));
  return (
    <>
      <select
        aria-label="Car plan"
        value={inLibrary?.id ?? "own"}
        onChange={(e) => {
          const chosen = library.car_plans.find((c) => String(c.id) === e.currentTarget.value);
          if (chosen) setProject(setPlan(project, chosen.plan));
        }}
      >
        {/* El del arnés puede no estar en esta biblioteca, o haber cambiado en ella. */}
        {plan && !inLibrary && <option value="own">{plan.name} (in this harness)</option>}
        {library.car_plans.map((c) => <option key={c.id} value={c.id}>{c.plan.name}</option>)}
      </select>
      <button onClick={openDialog} title="Load another car plan: a PDF or an image">Load plan…</button>
      {dialog}
    </>
  );
}

/** Todavía sin plano: elegir uno de la biblioteca o cargar el primero. */
export function CarPlanChooser(props: Props) {
  const { project, setProject, library } = props;
  const { openDialog, dialog } = useLoadPlan(props);
  return (
    <>
      <div className="diagram-empty">
        <p>Which car does this harness go in?</p>
        <p className="hint">Choose its plan, seen from above. Then drag each end to where it goes on the car, and you'll see whether every length reaches.</p>
        {library.car_plans.length > 0 && (
          <div className="car-plan-choices">
            {library.car_plans.map((c) => (
              <button key={c.id} onClick={() => setProject(setPlan(project, c.plan))}>
                <PlanThumbnail image={c.plan.image} />
                <span>{c.plan.name}</span>
                <span className="hint">{planSize(c.plan)}</span>
              </button>
            ))}
          </div>
        )}
        <button className="button-primary" onClick={openDialog}>Load a car plan…</button>
      </div>
      {dialog}
    </>
  );
}

function PlanThumbnail({ image }: { image: string }) {
  const src = usePlanImage(image);
  return src ? <img src={src} alt="" /> : null;
}

/** El plano, debajo del arnés. */
export function CarPlanLayer({ plan, pxPerMm }: { plan: Plan; pxPerMm: number }) {
  const src = usePlanImage(plan.image);
  const size = { width: plan.width_mm * pxPerMm, height: plan.height_mm * pxPerMm };
  return src ? (
    <img className="car-plan-layer" src={src} style={size} alt="" draggable={false} />
  ) : (
    <div className="car-plan-layer" style={size}>{src === null && `The drawing of ${plan.name} isn't in this file: load it again.`}</div>
  );
}
