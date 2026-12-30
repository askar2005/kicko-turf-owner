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

window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const originalUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const rewrittenUrl = rewriteUrl(input);
  const configurationError = getApiConfigurationError(originalUrl, rewrittenUrl);

  if (configurationError) {
    throw new Error(configurationError);
  }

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
}) as typeof window.fetch;

export {};
