/** These are work-unit sizes, not maximum document/file lengths. */
export const importConfig = Object.freeze({
  chunkCharacters: 32 * 1024,
  streamBytes: 256 * 1024,
  storageOverhead: 2.4,
  memoryFraction: 0.18,
});
export const abortImport = () =>
  new DOMException("Import cancelled", "AbortError");
export function checkAbort(signal) {
  if (signal?.aborted) throw abortImport();
}
export async function storageCapacity(storage = globalThis.navigator?.storage) {
  try {
    const e = await storage?.estimate?.();
    return Number.isFinite(e?.quota) && Number.isFinite(e?.usage)
      ? Math.max(0, e.quota - e.usage)
      : null;
  } catch {
    return null;
  }
}
export function memoryCapacity(
  deviceMemory = globalThis.navigator?.deviceMemory,
  heap = globalThis.performance?.memory?.jsHeapSizeLimit,
) {
  if (Number.isFinite(heap)) return heap * importConfig.memoryFraction;
  return Number.isFinite(deviceMemory)
    ? deviceMemory * 1024 ** 3 * importConfig.memoryFraction
    : null;
}
export function checkAllocation(bytes, budget = memoryCapacity()) {
  if (budget !== null && bytes > budget) throw Error("memoryCapacity");
}
export async function checkStorage(bytes, storage) {
  const available = await storageCapacity(storage);
  if (available !== null && bytes > available) throw Error("storageCapacity");
  return available;
}
export const resourceError = (e) =>
  e?.name === "QuotaExceededError"
    ? Error("storageCapacity")
    : e?.name === "RangeError" || e?.name === "InternalError"
      ? Error("memoryCapacity")
      : e;
export const yieldToUI = () => new Promise((resolve) => setTimeout(resolve, 0));
