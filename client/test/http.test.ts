import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, configureHttp, request } from '@/api/http';

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('http client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    configureHttp({ getToken: () => null, onUnauthorized: () => undefined });
  });

  it('sends the bearer token and unwraps data and meta from the envelope', async () => {
    configureHttp({ getToken: () => 'token-123', onUnauthorized: vi.fn() });
    const meta = { page: 2, limit: 10, total: 11, totalPages: 2 };
    const fetchMock = respond(200, { success: true, message: 'ok', meta, data: [{ id: 1 }] });

    const result = await request('/orders', { query: { page: 2, limit: 10, searchTerm: '', status: undefined } });

    expect(result).toEqual({ data: [{ id: 1 }], meta, message: 'ok' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/orders?page=2&limit=10'); // empty and undefined filters are left out
    expect(init.headers.Authorization).toBe('Bearer token-123');
  });

  it('turns an error envelope into an ApiRequestError with its code and field details', async () => {
    respond(400, { success: false, message: 'Some fields need attention.', errorCode: 'VALIDATION_ERROR', errorDetails: { quantity: 'Too big' } });

    const error = await request('/orders', { method: 'POST', body: {} }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 400, errorCode: 'VALIDATION_ERROR', errorDetails: { quantity: 'Too big' } });
  });

  it('signs the user out when the API rejects their token', async () => {
    const onUnauthorized = vi.fn();
    configureHttp({ getToken: () => 'expired', onUnauthorized });
    respond(401, { success: false, message: 'Your session has expired. Sign in again.', errorCode: 'UNAUTHORIZED' });

    await expect(request('/orders')).rejects.toThrow('Your session has expired');
    expect(onUnauthorized).toHaveBeenCalledWith('Your session has expired. Sign in again.');
  });

  it('reports a network failure in plain language', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('/orders')).rejects.toMatchObject({ errorCode: 'NETWORK_ERROR', status: 0 });
  });
});
