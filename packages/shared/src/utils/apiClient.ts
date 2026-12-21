export function getApiBaseUrl(): string {
  try {
    const raw =
      (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
        ?.VITE_API_BASE_URL || '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function getStorefrontUrl(): string {
  try {
    const raw =
      (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
        ?.VITE_STOREFRONT_URL || '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getAdminUrl(): string {
  try {
    const raw =
      (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
        ?.VITE_ADMIN_URL || '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}
