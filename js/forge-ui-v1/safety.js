// Forge UI 1.0.0. Compare only on install/restart. Native stores may reorder keys.
function canonical(value) {
  return JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
}
export function verifyRecovery(stored, current, revision, expected, dirty) {
  if (dirty || !stored || revision == null || revision !== expected || canonical(stored) !== canonical(current))
    throw new Error('Recovery verification failed. Save your work and try again.');
}
export async function signOutAccount(account) {
  // Auth observers dispose the old worker on success. Keep it alive on failure.
  const worker = account.sync;
  await account.api.sdk.signOut(account.api.auth);
  worker?.stop();
}
