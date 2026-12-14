import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { ApiRequestError, configureHttp, request } from '@/api/http';

const realFetch = globalThis.fetch;

/** Replaces fetch for one test; restored after each test. */
function stubFetch<T extends typeof fetch>(mock: T): T {
  globalThis.fetch = mock;
  return mock;
}

/** The parts of a fetch Response the HTTP client reads. */
function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function respond(status: number, body: unknown) {
  return stubFetch(jest.fn<typeof fetch>().mockResolvedValue(jsonResponse(status, body)));
}

describe('http client', () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
    configureHttp({ getToken: () => null, onUnauthorized: () => undefined });
  });

  it('sends the bearer token and unwraps data and meta from the envelope', async () => {
    configureHttp({ getToken: () => 'token-123', onUnauthorized: jest.fn() });
    const meta = { page: 2, limit: 10, total: 11, totalPages: 2 };
    const fetchMock = respond(200, { success: true, message: 'ok', meta, data: [{ id: 1 }] });

    const result = await request('/orders', { query: { page: 2, limit: 10, searchTerm: '', status: undefined } });

    expect(result).toEqual({ data: [{ id: 1 }], meta, message: 'ok' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/orders?page=2&limit=10'); // empty and undefined filters are left out
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer token-123');
  });

  it('turns an error envelope into an ApiRequestError with its code and field details', async () => {
    respond(400, { success: false, message: 'Some fields need attention.', errorCode: 'VALIDATION_ERROR', errorDetails: { quantity: 'Too big' } });

    const error = await request('/orders', { method: 'POST', body: {} }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 400, errorCode: 'VALIDATION_ERROR', errorDetails: { quantity: 'Too big' } });
  });

  it('signs the user out when the API rejects their token', async () => {
    const onUnauthorized = jest.fn();
    configureHttp({ getToken: () => 'expired', onUnauthorized });
    respond(401, { success: false, message: 'Your session has expired. Sign in again.', errorCode: 'UNAUTHORIZED' });

    await expect(request('/orders')).rejects.toThrow('Your session has expired');
    expect(onUnauthorized).toHaveBeenCalledWith('Your session has expired. Sign in again.');
  });

  it('reports a network failure in plain language', async () => {
    stubFetch(jest.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('/orders')).rejects.toMatchObject({ errorCode: 'NETWORK_ERROR', status: 0 });
  });
});
