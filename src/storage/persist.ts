/**
 * Asks the browser to keep this app's data (Moje dokumenty, settings) instead of clearing it by
 * itself when the phone runs low on room, or (Safari) after days without a visit. Quiet: Chrome and
 * Safari decide without asking the person (an installed app is usually granted); Firefox may ask
 * once. True when the data is kept; false where the browser cannot say or says no.
 */
export async function keepStorage(
  storage: Pick<StorageManager, 'persisted' | 'persist'> | undefined = navigator.storage,
): Promise<boolean> {
  try {
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
