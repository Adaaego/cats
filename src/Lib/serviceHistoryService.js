import { getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase/firebase';
import { createWorkspaceScope } from './firestoreScope';
import { FORM_IDS, defaultFields } from './collectionFormService';
import { DEFAULT_COLUMNS } from './serviceHistoryColumns';

// Read-only defaults avoid creating settings documents just by opening reports.
export async function loadServiceHistory(workspace) {
  const scope = createWorkspaceScope(workspace);
  const [history, ...forms] = await Promise.all(['serviceHistory', ...FORM_IDS].map(id => getDocFromServer(scope.doc('configurations', id))));
  const options = forms.flatMap((snap, i) => snap.exists() ? snap.data().fields : defaultFields(FORM_IDS[i])).filter(f => f.semanticKey !== 'offering');
  return { options, ...(history.exists() ? history.data() : {revision: 0, columns: DEFAULT_COLUMNS}) };
}
export async function saveServiceHistory(workspace, revision, columns) {
  if (!workspace.can('accounts.manage')) throw new Error('Configuration management permission is required.');
  if (columns.length > 3 || new Set(columns).size !== columns.length || columns.some(id => typeof id !== 'string' || !id)) throw new Error('Choose up to three distinct collection fields.');
  const scope = createWorkspaceScope(workspace);
  const ref = scope.doc('configurations', 'serviceHistory');
  // Revision checks prevent one administrator from overwriting another's changes.
  return runTransaction(db, async tx => {
    const current = await tx.get(ref);
    const forms = await Promise.all(FORM_IDS.map(id => tx.get(scope.doc('configurations', id))));
    const valid = forms.flatMap((snap, i) => snap.exists() ? snap.data().fields : defaultFields(FORM_IDS[i])).filter(f => f.semanticKey !== 'offering');
    if (columns.some(id => !valid.some(f => f.id === id))) throw new Error('A collection field is no longer available. Reload configuration.');
    if ((current.exists() ? current.data().revision : 0) !== revision) throw new Error('Configuration changed in another session. Reload before saving.');
    const next = {schemaVersion: 1, revision: revision + 1, columns};
    tx.set(ref, {...next, updatedAt: serverTimestamp()});
    return next;
  });
}
