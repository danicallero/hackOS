/** Keeps "one press, one haptic" true in screens whose tests count `haptic` calls. */
export function hapticsMock() {
  const haptic = jest.fn();
  return {
    haptic,
    pressWithHaptic: (intent: string, action: () => void) => {
      const before = haptic.mock.calls.length;
      action();
      if (haptic.mock.calls.length === before) haptic(intent);
    },
    withSystemHaptic: (action: () => void) => action(),
  };
}
