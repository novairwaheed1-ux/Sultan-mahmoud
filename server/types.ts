import type {
  Category,
  MenuItem,
  Offer,
  OrderLocation,
  OrderStatusHistoryEntry,
  OrderType,
  SiteSettings,
} from '../packages/shared/src/types/index.ts';

export interface KVNamespaceLike {
  get(key: string, type?: 'text' | 'json' | 'arrayBuffer' | 'stream'): Promise<unknown>;
  put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView,
    options?: { expiration?: number; expirationTtl?: number }
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface BackendEnv {
  NODE_ENV?: string;
  ENVIRONMENT?: string;
  CF_PAGES?: string;
  CF_PAGES_BRANCH?: string;
  CF_PAGES_URL?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  DATA_ENCRYPTION_KEY?: string;
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
  DELIVERY_PASSCODE?: string;
  ALLOWED_ORIGINS?: string;
  GOOGLE_MAPS_API_KEY?: string;
  VITE_GOOGLE_MAPS_API_KEY?: string;
  SULTAN_KV?: KVNamespaceLike;
  [key: string]: unknown;
}

export interface PagesExecutionContextLike {
  waitUntil?(promise: Promise<unknown>): void;
}

export interface EncryptedEnvelope {
  alg: 'AES-256-GCM';
  v: 1;
  iv: string;
  tag: string;
  ct: string;
  aad?: string;
}

export interface AdminTokenPayload {
  role: 'admin';
  email?: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

export interface ClaimedAdminHash {
  alg: 'PBKDF2-SHA256';
  iterations: number;
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}

export type VaultOrderStatus = 'received' | 'preparing' | 'on_the_way' | 'delivered' | 'cancelled';

export interface ServerVaultOrder {
  id: string;
  orderNumber: number;
  deliveryCode?: string;
  uid: string | null;
  orderType: OrderType;
  status: VaultOrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  items: unknown[];
  itemsCount: number;
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  grandTotal: number;
  location?: OrderLocation | null;
  paymentMethod: string;
  paymentStatus: string;
  createdAtIso: string;
  formattedDate: string;
  clientTimestamp: number;
  serverEnvelope: EncryptedEnvelope;
  integrityHash: string;
}

export interface CatalogSnapshotState {
  version: number;
  menuItems: MenuItem[];
  categories: Category[];
  offers: Offer[];
  settings: SiteSettings;
}

export class AppConfigError extends Error {
  readonly status = 503;
  readonly code = 'SERVER_MISCONFIGURED';

  constructor(message = 'Service configuration is incomplete.') {
    super(message);
    this.name = 'AppConfigError';
  }
}

export class PayloadTooLargeError extends Error {
  readonly status = 413;
  readonly code = 'PAYLOAD_TOO_LARGE';

  constructor(message = 'Payload exceeds allowed limit.') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

export class BadJsonError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_JSON';

  constructor(message = 'Invalid JSON request body.') {
    super(message);
    this.name = 'BadJsonError';
  }
}
