const LOCAL_API_BASE_URL = 'http://localhost:5000';
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const isDev = import.meta.env.DEV;
const isLocalPage = ['localhost', '127.0.0.1'].includes(window.location.hostname);

const API_BASE_URL = (configuredApiUrl || (isDev || isLocalPage ? LOCAL_API_BASE_URL : ''))
  .replace(/\/api\/?$/i, '')
  .replace(/\/$/, '');
const LOCAL_API_URLS = ['http://localhost:5000', 'http://127.0.0.1:5000'];

const isLocalApiRequest = (url: string) => LOCAL_API_URLS.some((localUrl) => url.startsWith(localUrl));

const rewriteUrl = (input: RequestInfo | URL) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!API_BASE_URL) return url;

  return LOCAL_API_URLS.reduce(
    (nextUrl, localUrl) => nextUrl.replace(localUrl, API_BASE_URL),
    url
  );
};

const getApiConfigurationError = (originalUrl: string, rewrittenUrl: string) => {
  if (!isDev && !isLocalPage && isLocalApiRequest(originalUrl) && !configuredApiUrl) {
    console.error('[API Config] VITE_API_URL is not configured for production.');
    return 'Unable to connect to the server. Please try again.';
  }

  if (window.location.protocol === 'https:' && rewrittenUrl.startsWith('http://')) {
    console.error('[API Config] Mixed content blocked: VITE_API_URL must use HTTPS in production.');
    return 'Unable to connect to the server. Please try again.';
  }

  return null;
};

const originalFetch = window.fetch.bind(window);
const inFlightGets = new Map<string, Promise<Response>>();

const isDeduplicatableGet = (url: string, init?: RequestInit) => {
  const method = String(init?.method || 'GET').toUpperCase();
  if (method !== 'GET') return false;
  if (init?.signal) return false;
  // Never deduplicate auth endpoints or mutations
  if (url.includes('/api/auth/')) return false;
  return true;
};

window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const originalUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const rewrittenUrl = rewriteUrl(input);
  const configurationError = getApiConfigurationError(originalUrl, rewrittenUrl);

  if (configurationError) {
    throw new Error(configurationError);
  }

  const doFetch = async () => {
    try {
      if (typeof input === 'string' || input instanceof URL) {
        return await originalFetch(rewrittenUrl, init);
      }

      if (rewrittenUrl !== input.url) {
        return await originalFetch(new Request(rewrittenUrl, input), init);
      }

      return await originalFetch(input, init);
    } catch (error) {
      if (error instanceof TypeError) {
        console.error(`[API Connection Error] Failed to reach ${rewrittenUrl}:`, error);
        throw new Error('Unable to connect to the server. Please try again.');
      }

      throw error;
    }
  };

  if (isDeduplicatableGet(rewrittenUrl, init)) {
    const authHeader =
      init?.headers instanceof Headers
        ? init.headers.get('Authorization') || ''
        : Array.isArray(init?.headers)
        ? init.headers.find(([k]) => k.toLowerCase() === 'authorization')?.[1] || ''
        : (init?.headers as Record<string, string> | undefined)?.Authorization ||
          (init?.headers as Record<string, string> | undefined)?.authorization ||
          '';
    const dedupeKey = `${rewrittenUrl}::${authHeader ? 'auth' : 'anon'}`;

    const existing = inFlightGets.get(dedupeKey);
    if (existing) {
      const res = await existing;
      return res.clone();
    }

    const promise = doFetch().finally(() => {
      inFlightGets.delete(dedupeKey);
    });
    inFlightGets.set(dedupeKey, promise);
    const res = await promise;
    return res.clone();
  }

  return doFetch();
}) as typeof window.fetch;

export {};
