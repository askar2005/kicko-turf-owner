export const BRAND_NAME = (import.meta.env.VITE_BRAND_NAME?.trim() || 'ANT TURF').toUpperCase();
export const ANT_TURF_ID =
  import.meta.env.VITE_TURF_ID?.trim() || import.meta.env.VITE_ANT_TURF_ID?.trim() || '';

const isLocalhost =
  typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

export const API_BASE_URL = (
  configuredApiUrl || (import.meta.env.DEV || isLocalhost ? 'http://localhost:5000' : '')
)
  .replace(/\/api\/?$/i, '')
  .replace(/\/$/, '');

export const isTurfConfigured = Boolean(ANT_TURF_ID);

export const isAllowedTurfId = (turfId?: string | null): boolean =>
  Boolean(ANT_TURF_ID && turfId && turfId === ANT_TURF_ID);

export const getOwnerTurfPath = (): string =>
  ANT_TURF_ID ? `/admin/turf/${ANT_TURF_ID}` : '/admin';

export const apiUrl = (path: string): string => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
};
