import {
  AESEncryptionKey,
  AESKeySize,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
} from "expo-crypto";
import * as SecureStore from "expo-secure-store";

/**
 * At-rest encryption for the two local caches a scanner device keeps:
 * the attendance roster (shared, wiped on logout) and each staff member's
 * offline scan queue (durable, kept isolated per signed-in user). Keys never
 * leave the device's Keychain/Keystore and, on iOS, are marked
 * `WHEN_UNLOCKED_THIS_DEVICE_ONLY` so an iCloud/iTunes backup of the
 * encrypted SQLite files cannot be restored to a different device and read.
 */

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const ROSTER_KEY_NAME = "scanner-roster-key";
const queueKeyName = (userId: number) => `scanner-queue-key-${userId}`;

const keys = new Map<string, Promise<AESEncryptionKey>>();

/** A failed read is not remembered: a locked phone's Keychain answers once it is unlocked. */
function keyNamed(name: string): Promise<AESEncryptionKey> {
  const known = keys.get(name);
  if (known) return known;
  const key = loadOrCreateKey(name);
  keys.set(name, key);
  key.catch(() => {
    if (keys.get(name) === key) keys.delete(name);
  });
  return key;
}

async function forgetKey(name: string): Promise<void> {
  keys.delete(name);
  await SecureStore.deleteItemAsync(name, SECURE_STORE_OPTIONS);
}

async function loadOrCreateKey(name: string): Promise<AESEncryptionKey> {
  const stored = await SecureStore.getItemAsync(name, SECURE_STORE_OPTIONS);
  if (stored) return AESEncryptionKey.import(stored, "base64");
  const key = await AESEncryptionKey.generate(AESKeySize.AES256);
  const encoded = await key.encoded("base64");
  await SecureStore.setItemAsync(name, encoded, SECURE_STORE_OPTIONS);
  return key;
}

/** Roster key is regenerated every time the roster is wiped (see resetRosterKey). */
export function getRosterKey(): Promise<AESEncryptionKey> {
  return keyNamed(ROSTER_KEY_NAME);
}

export function resetRosterKey(): Promise<void> {
  return forgetKey(ROSTER_KEY_NAME);
}

/**
 * Each signed-in user's offline scan queue is encrypted with its own key, so
 * a different staff member signing in on the same device cannot decrypt (or
 * even meaningfully query — see scanner-db's created_by_user_id scoping) a
 * predecessor's still-unsynced scans. The key is never deleted on logout:
 * that's what lets the same user sign back in later and recover their own
 * queued conflicts.
 */
export function getQueueKey(userId: number): Promise<AESEncryptionKey> {
  return keyNamed(queueKeyName(userId));
}

/**
 * Cryptographically forget one owner's queued scans after account closure.
 * The database rows are removed by scanner-db; deleting the Keychain/Keystore
 * material makes any abandoned encrypted copy unreadable as well.
 */
export function resetQueueKey(userId: number): Promise<void> {
  return forgetKey(queueKeyName(userId));
}

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Decodes a base64 string into raw bytes without relying on `atob`/`Buffer`
 * globals, which aren't guaranteed to exist in every RN/Hermes
 * environment this module runs in.
 *
 * expo-crypto's TS types claim `AESSealedData.fromCombined` accepts a plain
 * base64 string (`BinaryInput = string | Uint8Array | ArrayBuffer`), and
 * that's true for the iOS native bridge. On Android, though, the
 * native bridge throws `"Value is a string, expected an Object"` — it only
 * accepts decoded bytes. Decoding to a `Uint8Array` ourselves before calling
 * into the bridge works identically on both platforms, so we always do
 * it rather than relying on the (Android-incompatible) string overload.
 */
function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/={1,2}$/, "");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    const value = BASE64_CHARS.indexOf(char);
    if (value === -1) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

export async function encryptJson(value: unknown, key: AESEncryptionKey): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const sealed = await aesEncryptAsync(bytes, key);
  return sealed.combined("base64");
}

export async function decryptJson<T>(combined: string, key: AESEncryptionKey): Promise<T> {
  const sealed = AESSealedData.fromCombined(base64ToBytes(combined));
  const bytes = await aesDecryptAsync(sealed, key, { output: "bytes" });
  return JSON.parse(new TextDecoder().decode(bytes as Uint8Array)) as T;
}
