export interface OwnerProfile {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  phone?: string;
  role?: string;
  token?: string;
}

const parseJwtPayload = (token: string): Record<string, any> | null => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
};

export const isJwtExpired = (token?: string): boolean => {
  if (!token) return true;
  const payload = parseJwtPayload(token);
  if (!payload) return true;
  if (typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000) {
    return true;
  }
  return false;
};

export const clearOwnerAuth = (): void => {
  localStorage.removeItem('kicko_admin_authed');
  localStorage.removeItem('kicko_admin_profile');
  localStorage.removeItem('kicko_active_turf_id');
};

export const clearOwnerAuthAndRedirect = (): void => {
  clearOwnerAuth();
  if (window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
};

export const getValidOwnerProfile = (): OwnerProfile | null => {
  if (localStorage.getItem('kicko_admin_authed') !== 'true') {
    return null;
  }
  const profileStr = localStorage.getItem('kicko_admin_profile');
  if (!profileStr) {
    clearOwnerAuth();
    return null;
  }
  try {
    const profile = JSON.parse(profileStr) as OwnerProfile;
    const token = profile?.token;
    if (!token || isJwtExpired(token)) {
      clearOwnerAuth();
      return null;
    }
    const payload = parseJwtPayload(token);
    const role = String(profile.role || payload?.role || '').toLowerCase();
    if (role !== 'owner') {
      clearOwnerAuth();
      return null;
    }
    return profile;
  } catch {
    clearOwnerAuth();
    return null;
  }
};

export const getOwnerAuthHeaders = (): Record<string, string> => {
  const profile = getValidOwnerProfile();
  if (profile?.token) {
    return { Authorization: `Bearer ${profile.token}` };
  }
  return {};
};
