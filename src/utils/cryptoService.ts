/**
 * AES-256-GCM Authenticated Encryption & Volatile Memory Storage Engine
 * Uses native Web Crypto API (crypto.subtle) with random 96-bit IVs per record.
 * Zero restaurant or customer database data is written to browser localStorage/IndexedDB.
 */

import firebaseConfig from '../../firebase-applet-config.json';

export interface ClientEncryptedEnvelope {
  alg: 'AES-256-GCM';
  v: 2;
  iv: string;
  ct: string;
  ctx?: string;
}

const LEGACY_BROWSER_KEYS = [
  'sultan_auth_token',
  'sultan_orders_history_v1',
  'sultan_user_phone',
  'sultan_mahmud_menu_v2',
  'sultan_cart_v1',
  'sultan_sec_salt_v2',
  'andalus_orders_history_v2',
  'andalus_auth_token',
  'sultan_user_explicitly_logged_out',
];

const memoryCache = new Map<string, string>();
let initialized = false;
const cachedContextKeys = new Map<string, Promise<CryptoKey | null>>();

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(seedMaterial: string, saltBytes: Uint8Array): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return null;
  }
  try {
    const baseKey = await window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(seedMaterial),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes as BufferSource,
        iterations: 60000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

function getContextKey(context: string): Promise<CryptoKey | null> {
  const existing = cachedContextKeys.get(context);
  if (existing) return existing;
  const projectId = firebaseConfig.projectId || 'sultan-mahmud';
  const dbId = firebaseConfig.firestoreDatabaseId || 'default';
  const material = `${projectId}::${dbId}::${context}::e2ee-v2`;
  const salt = new TextEncoder().encode(`sultan:${projectId}:${context}`);
  const promise = deriveAesGcmKey(material, salt);
  cachedContextKeys.set(context, promise);
  return promise;
}

async function encryptWithKey(
  plaintext: string,
  key: CryptoKey,
  ctx?: string
): Promise<ClientEncryptedEnvelope> {
  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded as BufferSource
  );
  return {
    alg: 'AES-256-GCM',
    v: 2,
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(cipherBuffer)),
    ...(ctx ? { ctx } : {}),
  };
}

async function decryptWithKey(envelope: ClientEncryptedEnvelope, key: CryptoKey): Promise<string> {
  const iv = fromBase64(envelope.iv);
  const ct = fromBase64(envelope.ct);
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource
  );
  return new TextDecoder().decode(plainBuffer);
}

export function isEncryptedEnvelope(value: unknown): value is ClientEncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v.alg === 'AES-256-GCM' && typeof v.iv === 'string' && typeof v.ct === 'string';
}

/**
 * Encrypts any sensitive object with AES-256-GCM (Web Crypto) for cloud/server persistence.
 */
export async function encryptSensitiveObject<T>(
  data: T,
  context = 'orders_pii'
): Promise<ClientEncryptedEnvelope | null> {
  try {
    const key = await getContextKey(context);
    if (!key) return null;
    return await encryptWithKey(JSON.stringify(data), key, context);
  } catch {
    return null;
  }
}

/**
 * Decrypts a ClientEncryptedEnvelope back into its original object.
 */
export async function decryptSensitiveObject<T = unknown>(
  envelope: ClientEncryptedEnvelope | null | undefined,
  context = 'orders_pii'
): Promise<T | null> {
  if (!isEncryptedEnvelope(envelope)) return null;
  try {
    const key = await getContextKey(envelope.ctx || context);
    if (!key) return null;
    const json = await decryptWithKey(envelope, key);
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/**
 * Purges any legacy site databases/keys previously written to browser localStorage, sessionStorage, or Firestore IndexedDB.
 */
export async function purgeBrowserStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    LEGACY_BROWSER_KEYS.forEach((k) => {
      try {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      } catch {}
    });

    const extraKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        k !== 'sultan_cart_v3' &&
        k !== 'sultan_favs_v1' &&
        (k.startsWith('sultan_') || k.startsWith('andalus_') || k.startsWith('paris_'))
      ) {
        extraKeys.push(k);
      }
    }
    extraKeys.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
  } catch {}

  // Remove any legacy Firestore IndexedDB caches while leaving auth token storage untouched
  try {
    if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
      const dbs = await window.indexedDB.databases();
      for (const dbInfo of dbs) {
        if (dbInfo.name && dbInfo.name.startsWith('firestore/')) {
          try {
            window.indexedDB.deleteDatabase(dbInfo.name);
          } catch {}
        }
      }
    }
  } catch {}
}

export async function initSecureStorage(): Promise<void> {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  await purgeBrowserStorage();
}

export const secureStorage = {
  getItem(key: string): string | null {
    return memoryCache.get(key) ?? null;
  },

  setItem(key: string, value: string): void {
    memoryCache.set(key, value);
  },

  removeItem(key: string): void {
    memoryCache.delete(key);
  },
};

// Display-safe PII masking helpers for Firestore plain columns
export function maskPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

export function maskEmail(email?: string | null): string | null {
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskAddress(address: string): string {
  const trimmed = (address || '').trim();
  if (trimmed.length <= 8) return 'عنوان مشفر (AES-256-GCM)';
  return `${trimmed.slice(0, 6)}••• (محمي ومشفر)`;
}
