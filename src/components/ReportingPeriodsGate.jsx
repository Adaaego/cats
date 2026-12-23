import { Fragment } from "react";
import { useOrganization } from "../firebase/organizationContext";
import { useReportingPeriods } from "../Lib/reportingPeriodsService";

// A changed revision remounts filters, so every report uses the latest
// calendar without mixing old selected ranges and new grouping rules.
export default function ReportingPeriodsGate({ children }) {
  const workspace = useOrganization();
  const {settings,error,retry} = useReportingPeriods(workspace);
  if (error) return <div role="alert" className="surface-card p-5 space-y-2">
    <p className="font-medium text-destructive">Unable to load reporting periods.</p>
    <p className="text-sm text-muted-foreground">{error}</p>
    <button onClick={retry} className="text-sm font-medium text-primary underline">Try again</button>
  </div>;
  if (!settings) return <p className="surface-card p-5 text-sm text-muted-foreground">Loading reporting periods...</p>;
  return <Fragment key={workspace.organizationId + ":" + settings.revision}>{children(settings)}</Fragment>;
}
