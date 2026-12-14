import type { ApiFailure, ApiSuccess, PageMeta } from '@shared/orders';

/** An error the API answered with. Carries the machine code and per-field messages. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errorCode: string,
    readonly errorDetails: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

interface HttpHooks {
  /** Supplies the current access token, if any. */
  getToken: () => string | null;
  /** Called when the API rejects the token, so the app can sign the user out. */
  onUnauthorized: (message: string) => void;
}

let hooks: HttpHooks = { getToken: () => null, onUnauthorized: () => undefined };

/** Wired once at start-up by the auth store, which keeps this module free of Pinia. */
export function configureHttp(next: HttpHooks): void {
  hooks = next;
}

type Query = Record<string, string | number | boolean | undefined>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return `/api/v1${path}${search ? `?${search}` : ''}`;
}

/** Calls the API and unwraps the `{ success, message, meta, data }` envelope. */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; meta?: PageMeta; message: string }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = hooks.getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiRequestError(0, 'Cannot reach the server. Check your connection and try again.', 'NETWORK_ERROR');
  }

  const payload = (await response.json().catch(() => null)) as ApiSuccess<T> | ApiFailure | null;

  if (!response.ok || !payload || payload.success === false) {
    const failure = payload && payload.success === false ? payload : null;
    const error = new ApiRequestError(
      response.status,
      failure?.message ?? `The server answered ${response.status}. Please try again.`,
      failure?.errorCode ?? 'UNKNOWN_ERROR',
      failure?.errorDetails,
    );
    if (response.status === 401 && token) hooks.onUnauthorized(error.message);
    throw error;
  }

  return { data: payload.data, meta: payload.meta, message: payload.message };
}
