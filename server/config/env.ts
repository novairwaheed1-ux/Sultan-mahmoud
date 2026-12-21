import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { AppConfigError, type BackendEnv } from '../types.ts';

let ephemeralDevEncryptionKey: string | null = null;
let ephemeralDevSessionSecret: string | null = null;
let devWarningLogged = false;

function generateEphemeralHex(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isProductionRuntime(env: BackendEnv): boolean {
  return (
    env.CF_PAGES === '1' ||
    env.CF_PAGES === 'true' ||
    env.NODE_ENV === 'production' ||
    env.ENVIRONMENT === 'production'
  );
}

export function isCloudflareRuntime(env: BackendEnv): boolean {
  return env.CF_PAGES === '1' || env.CF_PAGES === 'true' || typeof env.CF_PAGES_URL === 'string';
}

export function getFirebaseProjectConfig(env: BackendEnv): {
  projectId: string;
  databaseId: string;
} {
  const projectId =
    (typeof env.FIREBASE_PROJECT_ID === 'string' && env.FIREBASE_PROJECT_ID.trim()) ||
    firebaseConfig.projectId ||
    '';
  const databaseId =
    (typeof env.FIREBASE_DATABASE_ID === 'string' && env.FIREBASE_DATABASE_ID.trim()) ||
    firebaseConfig.firestoreDatabaseId ||
    '(default)';
  return { projectId, databaseId };
}

export function getEnvAdminPasscode(env: BackendEnv): string | null {
  const raw = typeof env.ADMIN_PASSCODE === 'string' ? env.ADMIN_PASSCODE.trim() : '';
  return raw.length > 0 ? raw : null;
}

export function getEnvDeliveryPasscode(env: BackendEnv): string | null {
  const raw = typeof env.DELIVERY_PASSCODE === 'string' ? env.DELIVERY_PASSCODE.trim() : '';
  return raw.length > 0 ? raw : null;
}

export function getAllowedOriginsList(env: BackendEnv): string[] {
  const raw = typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS : '';
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);
}

export interface SecretConfig {
  encryptionKeyMaterial: string;
  sessionSecretMaterial: string;
}

export function resolveSecretsFailClosed(env: BackendEnv): SecretConfig {
  const rawEnc =
    typeof env.DATA_ENCRYPTION_KEY === 'string' ? env.DATA_ENCRYPTION_KEY.trim() : '';
  const rawSession = typeof env.SESSION_SECRET === 'string' ? env.SESSION_SECRET.trim() : '';

  if (isProductionRuntime(env)) {
    if (!rawEnc || rawEnc.length < 16 || !rawSession || rawSession.length < 16) {
      throw new AppConfigError(
        'Server cryptographic configuration is missing or insufficient for production.'
      );
    }
    return {
      encryptionKeyMaterial: rawEnc,
      sessionSecretMaterial: rawSession,
    };
  }

  // Local non-production preview fallback only
  if (!rawEnc || !rawSession) {
    if (!devWarningLogged) {
      devWarningLogged = true;
      console.warn(
        '[dev-security-notice] Ephemeral local keys active in non-production preview. Configure DATA_ENCRYPTION_KEY and SESSION_SECRET (>=16 chars) in Cloudflare Pages Secrets for production.'
      );
    }
    if (!ephemeralDevEncryptionKey) ephemeralDevEncryptionKey = generateEphemeralHex();
    if (!ephemeralDevSessionSecret) ephemeralDevSessionSecret = generateEphemeralHex();
  }

  return {
    encryptionKeyMaterial: rawEnc || ephemeralDevEncryptionKey!,
    sessionSecretMaterial: rawSession || ephemeralDevSessionSecret!,
  };
}

export function hasProductionConfigReady(env: BackendEnv): boolean {
  try {
    resolveSecretsFailClosed(env);
    return true;
  } catch {
    return false;
  }
}
