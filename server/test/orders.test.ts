import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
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
    expect(res.body.data.events).toEqual([
      { id: expect.any(Number), kind: 'created', fromStatus: null, toStatus: 'pending', changes: null, note: null, actor: 'Rina Okafor', at: expect.any(String) },
    ]);
  });
});

describe('authorization by role', () => {
  it('lets a viewer read but not create, change or delete orders (403)', async () => {
    const order = await createOrder();
    const viewer = await authAs('viewer');

    expect((await request(app).get('/api/v1/orders').set(viewer)).status).toBe(200);
    const create = await request(app).post('/api/v1/orders').set(viewer).send({ productName: 'Gearbox', quantity: 5, dueDate: TODAY });
    const patch = await request(app).patch(`/api/v1/orders/${order.id}`).set(viewer).send({ status: 'in_progress' });
    const remove = await request(app).delete(`/api/v1/orders/${order.id}`).set(viewer);
    expect([create.status, patch.status, remove.status]).toEqual([403, 403, 403]);
    expect(patch.body.errorCode).toBe('FORBIDDEN');
  });

  it('lets a planner edit but only a manager delete', async () => {
    const order = await createOrder();
    const planner = await authAs('planner');
    expect((await request(app).patch(`/api/v1/orders/${order.id}`).set(planner).send({ quantity: 10, version: 1 })).status).toBe(200);
    const refused = await request(app).delete(`/api/v1/orders/${order.id}`).set(planner);
    expect(refused.status).toBe(403);
    expect(refused.body.message).toBe('Your role (planner) is not allowed to do this. It needs: manager.');
    expect((await request(app).delete(`/api/v1/orders/${order.id}`).set(await authAs('manager'))).status).toBe(200);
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

  it('filters open work, high priority, large runs and a due-date range', async () => {
    const manager = await authAs('manager');
    const urgent = await createOrder({ quantity: 7500, dueDate: TODAY }); // score 99
    const large = await createOrder({ quantity: 12000, dueDate: '2026-04-30' });
    const small = await createOrder({ quantity: 40, dueDate: '2026-03-25' }); // score 47
    const cancelled = await createOrder({ quantity: 9000, dueDate: '2026-03-11' });
    await request(app).patch(`/api/v1/orders/${cancelled.id}`).set(manager).send({ status: 'cancelled', note: 'Customer withdrew.' });

    const ids = async (query: string) =>
      (await request(app).get(`/api/v1/orders?${query}&sortBy=orderNo`).set(manager)).body.data.map((o: { id: number }) => o.id);

    expect(await ids('open=true')).toEqual([urgent.id, large.id, small.id]);
    expect(await ids('open=false')).toEqual([cancelled.id]);
    expect(await ids('minPriority=70')).toEqual([urgent.id]); // the cancelled order has no priority
    expect(await ids('minQuantity=5000')).toEqual([urgent.id, large.id, cancelled.id]);
    expect(await ids('dueFrom=2026-03-11&dueTo=2026-03-25')).toEqual([small.id, cancelled.id]);
  });

  it('rejects unknown sort keys, unknown parameters and oversized pages', async () => {
    const viewer = await authAs('viewer');
    expect((await request(app).get('/api/v1/orders?role=admin').set(viewer)).status).toBe(400);
    expect((await request(app).get('/api/v1/orders?sortBy=password_hash').set(viewer)).status).toBe(400);
    expect((await request(app).get('/api/v1/orders?limit=1000').set(viewer)).status).toBe(400);
  });
});

describe('PATCH /api/orders/:id (status)', () => {
  it('moves an order through production and quality check, bumping the version and recording each step', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    const move = (status: string, version: number) => request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status, version });

    expect((await move('in_progress', 1)).body.data).toMatchObject({ status: 'in_progress', version: 2, completedOn: null });
    expect((await move('quality_check', 2)).body.data).toMatchObject({ status: 'quality_check', version: 3 });
    expect((await move('completed', 3)).body.data).toMatchObject({ status: 'completed', version: 4, completedOn: TODAY, priority: null });
    expect((await move('in_progress', 4)).body.data).toMatchObject({ status: 'in_progress', completedOn: null }); // reopen

    const detail = await request(app).get(`/api/v1/orders/${order.id}`).set(manager);
    expect(detail.body.data.events.map((e: { toStatus: string }) => e.toStatus)).toEqual(['pending', 'in_progress', 'quality_check', 'completed', 'in_progress']);
  });

  it('refuses an illegal move, such as skipping quality check, with 409 INVALID_TRANSITION', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    const res = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'completed' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ errorCode: 'INVALID_TRANSITION', message: expect.stringMatching(/Pending to Completed/) });

    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'in_progress' });
    const skip = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'completed' });
    expect(skip.body.errorCode).toBe('INVALID_TRANSITION');
  });

  it('requires a reason to reject or cancel, and keeps it in the history', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');

    const missing = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'cancelled' });
    expect(missing.status).toBe(400);
    expect(missing.body.errorDetails).toEqual({ note: 'Write a short reason.' });

    const cancelled = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'cancelled', note: 'Customer withdrew the order.' });
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', priority: null, overdue: false });

    const detail = await request(app).get(`/api/v1/orders/${order.id}`).set(manager);
    expect(detail.body.data.events.at(-1)).toMatchObject({ kind: 'status_changed', fromStatus: 'pending', toStatus: 'cancelled', note: 'Customer withdrew the order.' });
  });

  it('refuses a stale version with 409 VERSION_CONFLICT (optimistic locking)', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'in_progress', version: 1 });

    const stale = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'on_hold', version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.errorCode).toBe('VERSION_CONFLICT');
  });

  it('lets exactly one of two simultaneous writers win at the database level', async () => {
    const order = await createOrder();
    const change = { id: order.id, expectedVersion: 1, expectedStatus: 'pending', actorId: 1, today: TODAY, status: { to: 'in_progress' } } as const;

    const results = await Promise.all([OrderRepository.update(change), OrderRepository.update(change)]);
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

describe('PATCH /api/orders/:id (edit)', () => {
  it('edits the details, bumps the version and records old and new values', async () => {
    const order = await createOrder();
    const planner = await authAs('planner');
    const res = await request(app)
      .patch(`/api/v1/orders/${order.id}`)
      .set(planner)
      .send({ productName: 'Hydraulic valve HV-14', quantity: 3000, dueDate: '2026-03-24', version: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ productName: 'Hydraulic valve HV-14', quantity: 3000, dueDate: '2026-03-24', version: 2 });

    const detail = await request(app).get(`/api/v1/orders/${order.id}`).set(planner);
    expect(detail.body.data.events.at(-1)).toMatchObject({
      kind: 'updated',
      actor: 'Dev Patel',
      changes: { productName: { from: 'Hydraulic valve HV-12', to: 'Hydraulic valve HV-14' }, quantity: { from: 2500, to: 3000 } },
    });
  });

  it('writes nothing when no value actually changes', async () => {
    const order = await createOrder();
    const res = await request(app).patch(`/api/v1/orders/${order.id}`).set(await authAs('manager')).send({ quantity: 2500, version: 1 });
    expect(res.body.data.version).toBe(1);
    expect(await OrderRepository.findEvents(order.id)).toHaveLength(1);
  });

  it('requires the version being edited and refuses a stale one', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    const unversioned = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 10 });
    expect(unversioned.status).toBe(400);
    expect(unversioned.body.errorDetails.version).toBeDefined();

    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 10, version: 1 });
    const stale = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 20, version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.errorCode).toBe('VERSION_CONFLICT');
  });

  it('refuses moving the due date into the past but keeps an unchanged overdue date', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    const past = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ dueDate: '2026-03-01', version: 1 });
    expect(past.status).toBe(400);
    expect(past.body.errorDetails).toEqual({ dueDate: 'Due date cannot be in the past.' });

    await database.client.query(`UPDATE orders SET due_date = '2026-03-01' WHERE id = $1`, [order.id]);
    const sameDate = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ dueDate: '2026-03-01', quantity: 99, version: 1 });
    expect(sameDate.status).toBe(200);
    expect(sameDate.body.data).toMatchObject({ quantity: 99, overdue: true });
  });

  it('locks the details of a closed order until it is reopened', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'rejected', note: 'Drawing was wrong.', version: 1 });

    const locked = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 10, version: 2 });
    expect(locked.status).toBe(409);
    expect(locked.body).toMatchObject({ errorCode: 'ORDER_LOCKED', message: expect.stringMatching(/Reopen it/) });

    // Reopen and fix it in one request.
    const reopened = await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'pending', version: 2 });
    expect(reopened.body.data.status).toBe('pending');
    expect((await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 10, version: 3 })).status).toBe(200);
  });
});

describe('DELETE /api/orders/:id', () => {
  it('soft-deletes an order: it leaves lists and counts, and its history is kept', async () => {
    const order = await createOrder();
    await createOrder({ productName: 'Steel bracket SB-40' });
    const manager = await authAs('manager');

    const res = await request(app).delete(`/api/v1/orders/${order.id}?version=1`).set(manager);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, message: `Order ${order.orderNo} deleted.`, data: { id: order.id, orderNo: order.orderNo } });

    expect((await request(app).get(`/api/v1/orders/${order.id}`).set(manager)).status).toBe(404);
    expect((await request(app).get('/api/v1/orders').set(manager)).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/orders/summary').set(manager)).body.data.total).toBe(1);
    expect((await OrderRepository.findEvents(order.id)).map((e) => e.kind)).toEqual(['created', 'deleted']);
    expect((await request(app).delete(`/api/v1/orders/${order.id}`).set(manager)).status).toBe(404);
  });

  it('refuses to delete work in production, and a stale version', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    expect((await request(app).delete(`/api/v1/orders/${order.id}?version=7`).set(manager)).body.errorCode).toBe('VERSION_CONFLICT');

    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'in_progress' });
    const res = await request(app).delete(`/api/v1/orders/${order.id}`).set(manager);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ errorCode: 'ORDER_LOCKED', message: expect.stringMatching(/Cancel it instead/) });
  });

  it('allows deleting a cancelled order', async () => {
    const order = await createOrder();
    const manager = await authAs('manager');
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'cancelled', note: 'Duplicate of another order.' });
    expect((await request(app).delete(`/api/v1/orders/${order.id}`).set(manager)).status).toBe(200);
  });
});

describe('GET /api/orders/summary', () => {
  it('counts orders by status and reports the dashboard figures', async () => {
    const manager = await authAs('manager');
    const a = await createOrder({ dueDate: TODAY, quantity: 100 });
    const b = await createOrder({ dueDate: '2026-03-14', quantity: 300 });
    await createOrder({ dueDate: '2026-04-30', quantity: 6000 });
    const late = await createOrder({ dueDate: '2026-03-12', quantity: 7500 });
    await database.client.query(`UPDATE orders SET due_date = '2026-03-01' WHERE id = $1`, [late.id]);
    await request(app).patch(`/api/v1/orders/${a.id}`).set(manager).send({ status: 'in_progress' });
    for (const status of ['in_progress', 'quality_check', 'completed']) {
      await request(app).patch(`/api/v1/orders/${b.id}`).set(manager).send({ status });
    }

    const res = await request(app).get('/api/v1/orders/summary').set(manager);
    const { dueSoon, ...figures } = res.body.data;
    expect(figures).toEqual({
      total: 4,
      open: 3,
      byStatus: { pending: 2, in_progress: 1, on_hold: 0, quality_check: 0, completed: 1, rejected: 0, cancelled: 0 },
      overdue: 1,
      dueThisWeek: 1,
      highPriority: 2, // the late 7,500-unit order (99) and the one due today (83)
      largeRuns: 2,
      unitsInProgress: 100,
      completedOnTime: 1,
      onTimeRate: 1,
    });
    expect(dueSoon.overdue).toEqual({ pending: 1, in_progress: 0, on_hold: 0, quality_check: 0 });
    expect(dueSoon.days).toHaveLength(14);
    expect(dueSoon.days[0]).toEqual({ date: TODAY, counts: { pending: 0, in_progress: 1, on_hold: 0, quality_check: 0 } });
  });
});

describe('GET /api/orders/changes', () => {
  it('returns a marker that changes on every create, status change, edit and delete, and not on reads', async () => {
    const manager = await authAs('manager');
    const marker = async () => {
      const res = await request(app).get('/api/v1/orders/changes').set(manager);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      return res.body.data.marker as string;
    };

    const seen = [await marker()];
    const order = await createOrder();
    seen.push(await marker());
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'cancelled', note: 'Customer withdrew' });
    seen.push(await marker());
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ status: 'pending' });
    seen.push(await marker());
    await request(app).patch(`/api/v1/orders/${order.id}`).set(manager).send({ quantity: 10, version: 3 });
    seen.push(await marker());
    await request(app).delete(`/api/v1/orders/${order.id}`).set(manager);
    seen.push(await marker());

    expect(new Set(seen).size).toBe(seen.length);
    await request(app).get('/api/v1/orders').set(manager);
    await request(app).get('/api/v1/orders/summary').set(manager);
    expect(await marker()).toBe(seen.at(-1));
  });

  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/v1/orders/changes')).status).toBe(401);
  });
});

describe('platform', () => {
  it('serves the brief\'s unversioned paths as aliases of /api/v1', async () => {
    const manager = await authAs('manager');
    const created = await request(app).post('/api/orders').set(manager).send({ productName: 'Gearbox housing GH-3', quantity: 5, dueDate: TODAY });
    expect(created.status).toBe(201);
    expect(created.headers.location).toBe(`/api/orders/${created.body.data.id}`);
    expect((await request(app).get('/api/orders').set(manager)).body.meta.total).toBe(1);
    expect((await request(app).patch(`/api/orders/${created.body.data.id}`).set(manager).send({ status: 'in_progress' })).status).toBe(200);
  });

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
