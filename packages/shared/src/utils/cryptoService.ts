import firebaseConfig from '../../../../firebase-applet-config.json';
import { auth } from '../firebase/client';
import { apiUrl } from './apiClient';

export interface EncryptedEnvelope {
  alg: 'AES-256-GCM';
  v: 1;
  iv: string;
  tag: string;
  ct: string;
  aad?: string;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveLocalSessionKey(scope: string): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const uid = auth.currentUser?.uid || 'guest';
  const material = `${firebaseConfig.projectId}:${uid}:${scope}:sultan-mahmud-aes256`;
  const digest = await window.crypto.subtle.digest('SHA-256', textEncoder.encode(material));
  return window.crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptSensitiveObject(
  payload: unknown,
  context = 'user_data'
): Promise<EncryptedEnvelope | null> {
  try {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    if (token) {
      const resp = await fetch(apiUrl('/api/crypto/seal'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SultanMahmudApp',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ payload, context }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && data?.envelope) {
          return data.envelope as EncryptedEnvelope;
        }
      }
    }
  } catch {
    // Fall back to authenticated browser WebCrypto AES-256-GCM envelope
  }

  try {
    const key = await deriveLocalSessionKey(context);
    if (!key) return null;
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const aad = textEncoder.encode(context);
    const encrypted = await window.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
        tagLength: 128,
      },
      key,
      textEncoder.encode(JSON.stringify(payload))
    );

    const full = new Uint8Array(encrypted);
    const ct = full.subarray(0, full.length - 16);
    const tag = full.subarray(full.length - 16);

    return {
      alg: 'AES-256-GCM',
      v: 1,
      iv: arrayBufferToBase64(iv),
      tag: arrayBufferToBase64(tag),
      ct: arrayBufferToBase64(ct),
      aad: context,
    };
  } catch {
    return null;
  }
}

export async function decryptSensitiveObject<T = Record<string, unknown>>(
  envelope: EncryptedEnvelope | null | undefined,
  context = 'user_data',
  bearerOverride?: string | null
): Promise<T | null> {
  if (!envelope || envelope.alg !== 'AES-256-GCM' || !envelope.iv || !envelope.ct) {
    return null;
  }

  const effectiveContext = envelope.aad || context;
  try {
    const key = await deriveLocalSessionKey(effectiveContext);
    if (key) {
      const iv = base64ToUint8Array(envelope.iv);
      const ct = base64ToUint8Array(envelope.ct);
      const tag = base64ToUint8Array(envelope.tag);
      const combined = new Uint8Array(ct.length + tag.length);
      combined.set(ct, 0);
      combined.set(tag, ct.length);

      const decrypted = await window.crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: iv as BufferSource,
          additionalData: textEncoder.encode(effectiveContext),
          tagLength: 128,
        },
        key,
        combined
      );
      return JSON.parse(textDecoder.decode(decrypted)) as T;
    }
  } catch {
    // Try server unseal when sealed by server master key
  }

  try {
    const token = bearerOverride || (await auth.currentUser?.getIdToken().catch(() => null));
    if (!token) return null;

    const resp = await fetch(apiUrl('/api/crypto/unseal'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'SultanMahmudApp',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ envelope }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.ok && data?.data) return data.data as T;
    }
  } catch {
    return null;
  }

  return null;
}

export type ClientEncryptedEnvelope = EncryptedEnvelope;

export function maskPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}

export function maskAddress(address: string): string {
  const clean = (address || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 3)}***`;
  return `${clean.slice(0, 8)}***`;
}

export function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return '';
  const [name, domain] = email.split('@');
  if (name.length <= 2) return `*@${domain}`;
  return `${name.slice(0, 2)}***@${domain}`;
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
}

let secureInitStarted = false;
export async function initSecureStorage(): Promise<void> {
  if (secureInitStarted || typeof window === 'undefined') return;
  secureInitStarted = true;
  await purgeBrowserStorage();
}

