// Configuration reads run within the authenticated parish scope. All writes
// use a callable so a client cannot bypass financial validation or overwrite
// revision history, even if the UI is modified.
import {collection, getDocsFromServer, onSnapshot} from "firebase/firestore";
import {httpsCallable} from "firebase/functions";
import {functions} from "../firebase/firebase";
import {createWorkspaceScope} from "./firestoreScope";

const saveCallable = httpsCallable(functions, "saveAssessmentConfiguration");

export function subscribeToAssessments(workspace, onChange, onError) {
  const scope = createWorkspaceScope(workspace);
  return onSnapshot(scope.collection("assessment_configurations"), {includeMetadataChanges:true}, snapshot => {
    // Do not treat cached or pending records as confirmed saved settings.
    onChange(snapshot.docs.map(doc => ({...doc.data(), id:doc.id})), snapshot.metadata.fromCache);
  }, onError);
}

export function createAssessmentId(workspace) {
  return createWorkspaceScope(workspace).newDoc("assessment_configurations").id;
}

export async function saveAssessmentConfiguration(workspace, assessmentId, expectedRevision, values, operationId) {
  if (!workspace.can("accounts.manage")) throw new Error("Account management permission is required.");
  const scope = createWorkspaceScope(workspace);
  const result = await saveCallable({
    organizationId: scope.organizationId,
    assessmentId,
    expectedRevision,
    operationId,
    ...values,
  });
  return result.data;
}

export async function loadAssessmentHistory(workspace, assessmentId) {
  const scope = createWorkspaceScope(workspace);
  const snapshot = await getDocsFromServer(collection(scope.doc("assessment_configurations", assessmentId), "revisions"));
  return snapshot.docs.map(doc => doc.data()).sort((a,b) => b.revision - a.revision);
}

// A manual refresh uses the same server-side period calculation as the
// nightly scheduled job. Only the parish reference is sent by the browser.
export async function synchronizeAssessments(workspace) {
  if (!workspace.can("accounts.manage")) throw new Error("Assessment management permission is required.");
  const scope = createWorkspaceScope(workspace);
  const callable = httpsCallable(functions, "synchronizeAssessments", {timeout: 120000});
  const result = await callable({organizationId: scope.organizationId});
  return result.data;
}
