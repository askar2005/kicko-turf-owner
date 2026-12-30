const LOCAL_API_BASE_URL = 'http://localhost:5000';
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();
const isDev = import.meta.env.DEV;
const isLocalPage = ['localhost', '127.0.0.1'].includes(window.location.hostname);

const API_BASE_URL = (configuredApiUrl || (isDev || isLocalPage ? LOCAL_API_BASE_URL : ''))
  .replace(/\/api\/?$/i, '')
  .replace(/\/$/, '');
const LOCAL_API_URLS = ['http://localhost:5000', 'http://127.0.0.1:5000'];
const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const MAX_GET_RETRIES = 2;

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

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const originalFetch = window.fetch.bind(window);
const inFlightGets = new Map<string, Promise<Response>>();

const isSafeIdempotentGet = (url: string, init?: RequestInit) => {
  const method = String(init?.method || 'GET').toUpperCase();
  if (method !== 'GET') return false;
  if (init?.signal) return false;
  if (url.includes('/api/auth/')) return false;
  return true;
};

const getAuthMarker = (init?: RequestInit) => {
  if (init?.headers instanceof Headers) {
    return init.headers.get('Authorization') ? 'auth' : 'anon';
  }
  if (Array.isArray(init?.headers)) {
    return init.headers.some(([k, v]) => k.toLowerCase() === 'authorization' && Boolean(v)) ? 'auth' : 'anon';
  }
  const h = init?.headers as Record<string, string> | undefined;
  return h?.Authorization || h?.authorization ? 'auth' : 'anon';
};

window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const originalUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const rewrittenUrl = rewriteUrl(input);
  const configurationError = getApiConfigurationError(originalUrl, rewrittenUrl);

  if (configurationError) {
    throw new Error(configurationError);
  }

  const executeOnce = async () => {
    if (typeof input === 'string' || input instanceof URL) {
      return originalFetch(rewrittenUrl, init);
    }
    if (rewrittenUrl !== input.url) {
      return originalFetch(new Request(rewrittenUrl, input), init);
    }
    return originalFetch(input, init);
  };

  if (!isSafeIdempotentGet(rewrittenUrl, init)) {
    try {
      return await executeOnce();
    } catch (error) {
      if (error instanceof TypeError) {
        console.error(`[API Connection Error] Failed to reach ${rewrittenUrl}:`, error);
        throw new Error('Unable to connect to the server. Please try again.');
      }
      throw error;
    }
  }

  const dedupeKey = `${rewrittenUrl}::${getAuthMarker(init)}`;
  const existing = inFlightGets.get(dedupeKey);
  if (existing) {
    const res = await existing;
    return res.clone();
  }

  const promise = (async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_GET_RETRIES; attempt++) {
      try {
        const res = await executeOnce();
        if (RETRYABLE_STATUSES.has(res.status) && attempt < MAX_GET_RETRIES) {
          const delay = 800 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
          await wait(delay);
          continue;
        }
        return res;
      } catch (error) {
        lastError = error;
        if (error instanceof TypeError && attempt < MAX_GET_RETRIES) {
          const delay = 800 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
          await wait(delay);
          continue;
        }
        break;
      }
    }
    if (lastError instanceof TypeError) {
      console.error(`[API Connection Error] Failed to reach ${rewrittenUrl}:`, lastError);
      throw new Error('Unable to connect to the server. Please try again.');
    }
    throw lastError;
  })().finally(() => {
    inFlightGets.delete(dedupeKey);
  });

  inFlightGets.set(dedupeKey, promise);
  const res = await promise;
  return res.clone();
}) as typeof window.fetch;

export {};
