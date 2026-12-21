/**
 * Server-Verified Admin Authentication Client
 * Holds the HMAC-signed Bearer token strictly in JavaScript memory (never in localStorage/sessionStorage).
 */

let inMemoryAdminBearerToken: string | null = null;

export interface AdminAuthStatus {
  needsSetup: boolean;
  source: 'env' | 'claimed' | 'configured' | 'unconfigured' | 'google_required';
}

export async function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  try {
    const res = await fetch('/api/admin/status', {
      method: 'GET',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) {
      return { needsSetup: true, source: 'unconfigured' };
    }
    const data = await res.json();
    return {
      needsSetup: Boolean(data.needsSetup),
      source: data.source || 'configured',
    };
  } catch {
    return { needsSetup: false, source: 'configured' };
  }
}

export async function claimInitialAdminPassword(
  passcode: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.token) {
      return { ok: false, error: data.error || 'تعذر حفظ كلمة مرور الإدارة.' };
    }
    inMemoryAdminBearerToken = data.token;
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

async function authenticateAdminPasscodeEndpoint(
  endpoint: '/api/admin/login' | '/api/admin/verify-section',
  inputPassword: string
): Promise<{ ok: boolean; needsSetup?: boolean; error?: string }> {
  try {
    if (!inputPassword || typeof inputPassword !== 'string') {
      return { ok: false, error: 'يرجى إدخال كلمة المرور أولاً.' };
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ passcode: inputPassword.trim() }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.token) {
      return {
        ok: false,
        needsSetup: Boolean(data.needsSetup),
        error: data.error || 'كلمة المرور غير صحيحة.',
      };
    }
    inMemoryAdminBearerToken = data.token;
    return { ok: true };
  } catch {
    return { ok: false, error: 'حدث خطأ أثناء التحقق من الخادم.' };
  }
}

export async function verifyAdminPassword(
  inputPassword: string
): Promise<{ ok: boolean; needsSetup?: boolean; error?: string }> {
  return authenticateAdminPasscodeEndpoint('/api/admin/login', inputPassword);
}

export async function verifySectionPasscode(
  inputPassword: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await authenticateAdminPasscodeEndpoint('/api/admin/verify-section', inputPassword);
  return { ok: res.ok, error: res.error };
}

export async function verifyDeliveryMapPasscode(
  inputPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!inputPassword || typeof inputPassword !== 'string') {
      return { ok: false, error: 'يرجى إدخال كلمة مرور الدليفري أولاً.' };
    }
    const res = await fetch('/api/delivery/verify-access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ passcode: inputPassword.trim() }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'كلمة مرور الدليفري غير صحيحة.',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'حدث خطأ أثناء التحقق من الخادم.' };
  }
}

export async function verifyAdminWithGoogleToken(
  firebaseIdToken: string
): Promise<{ ok: boolean; email?: string; error?: string }> {
  try {
    if (!firebaseIdToken) {
      return { ok: false, error: 'رمز توثيق Google غير متوفر.' };
    }
    const res = await fetch('/api/admin/verify-google', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
    });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.token) {
      return { ok: false, error: data.error || 'هذا الحساب غير مصرح له بإدارة المتجر.' };
    }
    inMemoryAdminBearerToken = data.token;
    return { ok: true, email: data.email };
  } catch {
    return { ok: false, error: 'تعذر التحقق من صلاحية الإدارة على الخادم.' };
  }
}

export function getAdminBearerToken(): string | null {
  return inMemoryAdminBearerToken;
}

export function isAdminLoggedIn(): boolean {
  return Boolean(inMemoryAdminBearerToken);
}

export function logoutAdmin(): void {
  inMemoryAdminBearerToken = null;
}
