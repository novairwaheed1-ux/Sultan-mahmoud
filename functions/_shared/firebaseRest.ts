import { ADMIN_EMAIL } from '../../src/data/storeDefaults.ts';
import type { BackendEnv, EncryptedEnvelope, VerifiedFirebaseUser } from './types.ts';
import { base64UrlToBytes, base64UrlToUtf8 } from './crypto.ts';
import { getFirebaseProjectConfig } from './env.ts';

interface GoogleJwk extends JsonWebKey {
  kid: string;
  alg?: string;
}

let cachedJwks: Map<string, GoogleJwk> = new Map();
let jwksExpiresAt = 0;

async function fetchGooglePublicJwks(): Promise<Map<string, GoogleJwk>> {
  const now = Date.now();
  if (now < jwksExpiresAt && cachedJwks.size > 0) {
    return cachedJwks;
  }

  const resp = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(5000) }
  );
  if (!resp.ok) {
    throw new Error('JWK_FETCH_FAILED');
  }

  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 1800;

  const data = (await resp.json()) as { keys?: GoogleJwk[] };
  const map = new Map<string, GoogleJwk>();
  if (Array.isArray(data.keys)) {
    for (const k of data.keys) {
      if (k?.kid) map.set(k.kid, k);
    }
  }
  if (map.size === 0) {
    throw new Error('EMPTY_JWK_SET');
  }
  cachedJwks = map;
  jwksExpiresAt = now + maxAgeSec * 1000;
  return cachedJwks;
}

export async function verifyFirebaseIdToken(
  idToken: string | undefined,
  env: BackendEnv
): Promise<VerifiedFirebaseUser | null> {
  const { projectId } = getFirebaseProjectConfig(env);
  if (!idToken || typeof idToken !== 'string' || !projectId) return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlToUtf8(parts[0])) as { alg?: string; kid?: string };
    const payload = JSON.parse(base64UrlToUtf8(parts[1])) as Record<string, unknown>;

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      (typeof payload.iat === 'number' && payload.iat > nowSec + 300)
    ) {
      return null;
    }

    const jwks = await fetchGooglePublicJwks();
    const jwk = jwks.get(header.kid);
    if (!jwk) return null;

    const key = await globalThis.crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signatureBytes = base64UrlToBytes(parts[2]);

    const validSig = await globalThis.crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      signatureBytes as BufferSource,
      signingInput as BufferSource
    );

    if (!validSig) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

export function isAuthorizedAdminUser(fbUser: VerifiedFirebaseUser | null): boolean {
  return Boolean(
    fbUser &&
      fbUser.emailVerified &&
      fbUser.email &&
      fbUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

// ====================================================
// Firestore REST Value Codec & Client
// ====================================================
export function decodeFirestoreValue(val: any): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(decodeFirestoreValue)
      : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeFirestoreDocument<T = Record<string, unknown>>(docObj: {
  name?: string;
  fields?: Record<string, unknown>;
  updateTime?: string;
}): (T & { id: string; _updateTime?: string }) | null {
  if (!docObj?.fields) return null;
  const id = docObj.name ? docObj.name.split('/').pop() || '' : '';
  const decoded: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(docObj.fields)) {
    decoded[k] = decodeFirestoreValue(v);
  }
  if (docObj.updateTime) {
    decoded._updateTime = docObj.updateTime;
  }
  return decoded as T & { id: string; _updateTime?: string };
}

function getFirestoreBaseUrl(env: BackendEnv): string | null {
  const { projectId, databaseId } = getFirebaseProjectConfig(env);
  if (!projectId) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents`;
}

export async function fetchPublicCollectionRest<T>(
  env: BackendEnv,
  collectionName: string
): Promise<Array<T & { id: string; _updateTime?: string }> | null> {
  const baseUrl = getFirestoreBaseUrl(env);
  if (!baseUrl) return null;
  try {
    const url = `${baseUrl}/${encodeURIComponent(collectionName)}?pageSize=250`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, unknown>; updateTime?: string }>;
    };
    if (!Array.isArray(data.documents) || data.documents.length === 0) return [];
    const results: Array<T & { id: string; _updateTime?: string }> = [];
    for (const d of data.documents) {
      const dec = decodeFirestoreDocument<T>(d);
      if (dec) results.push(dec);
    }
    return results;
  } catch {
    return null;
  }
}

export async function fetchPublicDocRest<T>(
  env: BackendEnv,
  collectionName: string,
  docId: string
): Promise<(T & { id: string; _updateTime?: string }) | null> {
  const baseUrl = getFirestoreBaseUrl(env);
  if (!baseUrl) return null;
  try {
    const url = `${baseUrl}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    return decodeFirestoreDocument<T>(data);
  } catch {
    return null;
  }
}

export async function queryOrdersRest(
  env: BackendEnv,
  firebaseIdToken: string,
  options: { uid?: string; limit?: number }
): Promise<Array<Record<string, unknown>> | null> {
  const baseUrl = getFirestoreBaseUrl(env);
  if (!baseUrl || !firebaseIdToken) return null;

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'orders' }],
    limit: options.limit ?? 80,
  };

  if (options.uid) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'userId' },
        op: 'EQUAL',
        value: { stringValue: options.uid },
      },
    };
  } else {
    structuredQuery.orderBy = [
      { field: { fieldPath: 'clientTimestamp' }, direction: 'DESCENDING' },
    ];
  }

  try {
    const res = await fetch(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, unknown>; updateTime?: string };
    }>;
    const out: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      if (row?.document) {
        const dec = decodeFirestoreDocument<Record<string, unknown>>(row.document);
        if (dec) out.push(dec);
      }
    }
    return out;
  } catch {
    return null;
  }
}

export async function getOrderDocRest(
  env: BackendEnv,
  firebaseIdToken: string,
  orderId: string
): Promise<Record<string, unknown> | null> {
  const baseUrl = getFirestoreBaseUrl(env);
  if (!baseUrl || !firebaseIdToken || !orderId) return null;
  try {
    const res = await fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${firebaseIdToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      name?: string;
      fields?: Record<string, unknown>;
      updateTime?: string;
    };
    return decodeFirestoreDocument<Record<string, unknown>>(data);
  } catch {
    return null;
  }
}

export async function patchOrderDocFieldsRest(
  env: BackendEnv,
  firebaseIdToken: string,
  orderId: string,
  fieldsPatch: Record<string, unknown>
): Promise<boolean> {
  const baseUrl = getFirestoreBaseUrl(env);
  if (!baseUrl || !firebaseIdToken || !orderId) return false;

  const fieldPaths = Object.keys(fieldsPatch).filter((k) => fieldsPatch[k] !== undefined);
  if (fieldPaths.length === 0) return false;

  const queryParams = fieldPaths
    .map((fp) => `updateMask.fieldPaths=${encodeURIComponent(fp)}`)
    .join('&');

  const encodedFields: Record<string, unknown> = {};
  for (const fp of fieldPaths) {
    encodedFields[fp] = encodeFirestoreValue(fieldsPatch[fp]);
  }

  try {
    const res = await fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}?${queryParams}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
      body: JSON.stringify({ fields: encodedFields }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type DecryptedEnvelope = EncryptedEnvelope;
