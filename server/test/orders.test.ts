import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { computePriority } from '../../shared/priority.js';
import { OrderRepository } from '../src/app/modules/Order/order.repository.js';
import { database } from '../src/database/index.js';
import { app, authAs, createOrder, resetOrders, setupTestDatabase, teardownTestDatabase, TODAY } from './helpers.js';

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);
beforeEach(resetOrders);

describe('POST /api/orders', () => {
  it('creates a pending order with a server-assigned number, priority and Location header', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(await authAs('manager'))
      .send({ productName: 'Hydraulic valve HV-12', quantity: 2500, dueDate: '2026-03-24' });

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/v1/orders/${res.body.data.id}`);
    expect(res.body).toMatchObject({ success: true, message: expect.stringMatching(/^Order PO-\d{4}-0001 created\.$/) });
    expect(res.body.data).toMatchObject({
      orderNo: expect.stringMatching(/^PO-\d{4}-0001$/),
      status: 'pending',
      version: 1,
      completedOn: null,
      createdBy: 'Rina Okafor',
      overdue: false,
      priority: { score: 65, band: 'medium' },
    });
  });

  it('returns 400 with a message per invalid field', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(await authAs('manager'))
      .send({ productName: 'A', quantity: 0, dueDate: '2026-03-01' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      message: 'Some fields need attention.',
      errorDetails: {
        productName: 'Enter a product name of at least 2 characters.',
        quantity: 'Quantity must be a whole number greater than 0.',
        dueDate: 'Due date cannot be in the past.',
      },
    });
  });

  it('rejects malformed JSON with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/v1/orders')
      .set(await authAs('manager'))
      .set('Content-Type', 'application/json')
      .send('{"productName": ');
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('INVALID_JSON');
  });

  it('records the creation in the audit history', async () => {
    const order = await createOrder();
    const res = await request(app).get(`/api/v1/orders/${order.id}`).set(await authAs('viewer'));
    expect(res.body.data.events).toEqual([{ id: expect.any(Number), fromStatus: null, toStatus: 'pending', actor: 'Rina Okafor', at: expect.any(String) }]);
  });
});

describe('authorization by role', () => {
  it('lets a viewer read but not create or change orders (403)', async () => {
    const order = await createOrder();
    const viewer = await authAs('viewer');

    expect((await request(app).get('/api/v1/orders').set(viewer)).status).toBe(200);
    const create = await request(app).post('/api/v1/orders').set(viewer).send({ productName: 'Gearbox', quantity: 5, dueDate: TODAY });
    const patch = await request(app).patch(`/api/v1/orders/${order.id}`).set(viewer).send({ status: 'in_progress' });
    expect(create.status).toBe(403);
    expect(patch.status).toBe(403);
    expect(patch.body.errorCode).toBe('FORBIDDEN');
  });

  it('lets a planner create and change orders', async () => {
    const planner = await authAs('planner');
    const create = await request(app).post('/api/v1/orders').set(planner).send({ productName: 'Gearbox housing', quantity: 5, dueDate: TODAY });
    expect(create.status).toBe(201);
    const patch = await request(app).patch(`/api/v1/orders/${create.body.data.id}`).set(planner).send({ status: 'in_progress', version: 1 });
    expect(patch.status).toBe(200);
  });
});

describe('GET /api/orders', () => {
  it('paginates and reports totals', async () => {
    for (let i = 0; i < 12; i++) await createOrder({ productName: `Bracket ${i + 1}` });
    const res = await request(app).get('/api/v1/orders?page=3&limit=5').set(await authAs('viewer'));
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 3, limit: 5, total: 12, totalPages: 3 });
    expect(res.body.data).toHaveLength(2);
  });

  it('filters by status, search text and overdue', async () => {
    const valve = await createOrder({ productName: 'Hydraulic valve HV-12' });
    await createOrder({ productName: 'Steel bracket SB-40' });
    await request(app).patch(`/api/v1/orders/${valve.id}`).set(await authAs('manager')).send({ status: 'in_progress' });
    // Back-date one open order to make it overdue.
    const late = await createOrder({ productName: 'Pump impeller PI-7' });
    await database.client.query(`UPDATE orders SET due_date = '2026-03-01' WHERE id = $1`, [late.id]);

    const viewer = await authAs('viewer');
    const byStatus = await request(app).get('/api/v1/orders?status=in_progress').set(viewer);
    const bySearch = await request(app).get('/api/v1/orders?searchTerm=bracket').set(viewer);
    const overdue = await request(app).get('/api/v1/orders?overdue=true').set(viewer);

    expect(byStatus.body.data.map((o: { id: number }) => o.id)).toEqual([valve.id]);
    expect(bySearch.body.data.map((o: { productName: string }) => o.productName)).toEqual(['Steel bracket SB-40']);
    expect(overdue.body.data).toHaveLength(1);
    expect(overdue.body.data[0]).toMatchObject({ id: late.id, overdue: true });
  });

  it('treats search wildcards literally', async () => {
    await createOrder({ productName: 'Valve 100% tested' });
    await createOrder({ productName: 'Valve standard' });
    const res = await request(app).get('/api/v1/orders').query({ searchTerm: '100%' }).set(await authAs('viewer'));
    expect(res.body.data).toHaveLength(1);
  });

  it('sorts by priority in SQL exactly as the shared priority function ranks orders', async () => {
    const specs = [
      [40, '2026-04-30'], [12000, '2026-03-10'], [800, '2026-03-15'], [2500, '2026-03-24'],
      [5, '2026-03-11'], [7500, '2026-04-05'], [250, '2026-03-12'], [1000000, '2026-05-01'],
    ] as const;
    for (const [quantity, dueDate] of specs) await createOrder({ quantity, dueDate });

    const res = await request(app).get('/api/v1/orders?sortBy=priority&limit=100').set(await authAs('viewer'));
    const scores = res.body.data.map((o: { quantity: number; dueDate: string }) => computePriority({ ...o, status: 'pending' }, TODAY)!.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(res.body.data.map((o: { priority: { score: number } }) => o.priority.score)).toEqual(scores);
  });

  it('rejects unknown sort keys, unknown parameters and oversized pages', async () => {
    const viewer = await authAs('viewer');
    expect((await request(app).get('/api/v1/orders?role=admin').set(viewer)).status).toBe(400);
    expect((await request(app).get('/api/v1/orders?sortBy=password_hash').set(viewer)).status).toBe(400);
    expect((await request(app).get('/api/v1/orders?limit=1000').set(viewer)).status).toBe(400);
  });
});

describe('PATCH /api/orders/:id', () => {
  it('moves an order through its life cycle, bumping the version and recording each step', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');

    const started = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'in_progress', version: 1 });
    expect(started.body.data).toMatchObject({ status: 'in_progress', version: 2, completedOn: null });

    const completed = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'completed', version: 2 });
    expect(completed.body.data).toMatchObject({ status: 'completed', version: 3, completedOn: TODAY, priority: null });

    const detail = await request(app).get(`/api/v1/orders/${order.id}`).set(manager);
    expect(detail.body.data.events.map((e: { toStatus: string }) => e.toStatus)).toEqual(['pending', 'in_progress', 'completed']);
  });

  it('refuses an illegal move with 409 INVALID_TRANSITION', async () => {
    const order = await createOrder();
    const res = await request(app).patch(`/api/v1/orders/${order.id}`).set(await authAs('manager')).send({ status: 'completed' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ errorCode: 'INVALID_TRANSITION', message: expect.stringMatching(/Pending to Completed/) });
  });

  it('refuses a stale version with 409 VERSION_CONFLICT (optimistic locking)', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'in_progress', version: 1 });

    const stale = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'completed', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.errorCode).toBe('VERSION_CONFLICT');
  });

  it('lets exactly one of two simultaneous writers win at the database level', async () => {
    const order = await createOrder();
    const change = { id: order.id, from: 'pending', to: 'in_progress', expectedVersion: 1, actorId: 1, today: TODAY } as const;

    const results = await Promise.all([OrderRepository.updateStatus(change), OrderRepository.updateStatus(change)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await OrderRepository.findEvents(order.id)).toHaveLength(2); // created + one status change
  });

  it('answers 404 for a missing order and 400 for a bad id or body', async () => {
    const manager = await authAs('manager');
    expect((await request(app).patch('/api/v1/orders/999').set(manager).send({ status: 'in_progress' })).status).toBe(404);
    expect((await request(app).patch('/api/v1/orders/abc').set(manager).send({ status: 'in_progress' })).status).toBe(400);
    expect((await request(app).patch('/api/v1/orders/1').set(manager).send({ status: 'shipped' })).status).toBe(400);
  });
});

describe('GET /api/orders/summary', () => {
  it('counts orders by status, overdue, due this week and on-time completion', async () => {
    const manager = await authAs('manager');
    const a = await createOrder({ dueDate: TODAY, quantity: 100 });
    const b = await createOrder({ dueDate: '2026-03-14', quantity: 300 });
    await createOrder({ dueDate: '2026-04-30' });
    await request(app).patch(`/api/v1/orders/${a.id}`).set(manager).send({ status: 'in_progress' });
    await request(app).patch(`/api/v1/orders/${b.id}`).set(manager).send({ status: 'in_progress' });
    await request(app).patch(`/api/v1/orders/${b.id}`).set(manager).send({ status: 'completed' });

    const res = await request(app).get('/api/v1/orders/summary').set(manager);
    expect(res.body.data).toEqual({
      total: 3,
      pending: 1,
      inProgress: 1,
      completed: 1,
      overdue: 0,
      dueThisWeek: 1,
      unitsInProgress: 100,
      onTimeRate: 1,
    });
  });
});

describe('platform', () => {
  it('reports health without authentication', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('answers unknown API routes with a JSON 404 and sets security headers', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.errorCode).toBe('NOT_FOUND');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
