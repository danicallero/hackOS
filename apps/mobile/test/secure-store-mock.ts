/** In-memory Keychain/Keystore. The store is read lazily: the module loads before the suite's Map. */
export function secureStoreMock(store: () => Map<string, string>) {
  return {
    getItemAsync: jest.fn(async (key: string) => store().get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store().set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store().delete(key);
    }),
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
  };
}
