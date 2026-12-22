import { valkey } from "../../lib/valkey.js";

/**
 * #966: the foreground app starts its activities itself; a push-to-start at the same moment
 * would leave a duplicate the server cannot address. When Valkey is unavailable the worker
 * starts remotely: a possible duplicate beats no activity.
 */
const FOREGROUND_WINDOW_SECONDS = 30;

const key = (deviceRowId: number) => `live-activities:foreground:${deviceRowId}`;

export async function markDeviceForeground(deviceRowId: number): Promise<void> {
  try {
    await valkey.set(key(deviceRowId), "1", "EX", FOREGROUND_WINDOW_SECONDS);
  } catch (err) {
    console.warn("live-activities: foreground mark unavailable", err);
  }
}

export async function foregroundDevices(deviceRowIds: number[]): Promise<Set<number>> {
  if (deviceRowIds.length === 0) return new Set();
  try {
    const values = await valkey.mget(deviceRowIds.map(key));
    return new Set(deviceRowIds.filter((_, index) => values[index] !== null));
  } catch (err) {
    console.warn("live-activities: foreground marks unavailable", err);
    return new Set();
  }
}
