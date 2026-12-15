import type { Issue } from "./flowData";

/** El punto de color de un nodo o un tramo con algo en Checks. */
export function IssueDot({ issue }: { issue: Issue | null }) {
  if (!issue) return null;
  return <span className={`status-dot status-dot-${issue}`} title={issue === "error" ? "Has errors (see Checks)" : "Has warnings (see Checks)"} />;
}
