import Storage from "expo-sqlite/kv-store";

/**
 * H4: what is answered per phone, not per account: whatever was chosen on the web, notifications
 * are decided on each installation and dietary data entered elsewhere is read back once.
 * Outside the offline cache, so clearing it or signing out does not ask again.
 */
export type DeviceStep = "dietary_review" | "notifications";

const key = (userId: number) => `hackos:onboarding:${userId}`;

export async function readDeviceSteps(userId: number): Promise<DeviceStep[]> {
  try {
    const raw = await Storage.getItem(key(userId));
    return raw ? (JSON.parse(raw) as DeviceStep[]) : [];
  } catch (error) {
    console.warn("Could not read the finished onboarding steps", error);
    return [];
  }
}

export async function markDeviceStep(userId: number, step: DeviceStep): Promise<void> {
  const steps = await readDeviceSteps(userId);
  if (!steps.includes(step)) {
    await Storage.setItem(key(userId), JSON.stringify([...steps, step]));
  }
}

const guideKey = (userId: number, guide: string) => `${key(userId)}:${guide}`;

/** Where a step of several pages was left on this phone; null at its start. */
export async function readGuidePart(userId: number, guide: string): Promise<string | null> {
  try {
    return await Storage.getItem(guideKey(userId, guide));
  } catch (error) {
    console.warn("Could not read where the onboarding step was left", error);
    return null;
  }
}

export async function saveGuidePart(
  userId: number,
  guide: string,
  part: string | null,
): Promise<void> {
  try {
    if (part === null) await Storage.removeItem(guideKey(userId, guide));
    else await Storage.setItem(guideKey(userId, guide), part);
  } catch (error) {
    console.warn("Could not keep where the onboarding step was left", error);
  }
}
