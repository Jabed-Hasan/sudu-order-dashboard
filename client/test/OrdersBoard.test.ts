import { mount } from '@vue/test-utils';
import { describe, expect, it } from '@jest/globals';
import OrdersBoard from '@/components/OrdersBoard.vue';
import { makeOrder } from './fixtures';

const baseProps = {
  canWrite: true,
  canDelete: false,
  busyIds: new Set<number>(),
  searchTerm: '',
  today: '2099-03-10',
};

type Props = InstanceType<typeof OrdersBoard>['$props'];
const mountBoard = (props: Partial<Props> = {}) => mount(OrdersBoard, { props: { ...baseProps, orders: [makeOrder()], ...props } });
/** The card's own Edit and Delete buttons (the top row; a phone shows the same pair in the button row). */
const cardIcons = (wrapper: ReturnType<typeof mountBoard>) => wrapper.findAll('.kt .kx button').map((button) => button.attributes('aria-label'));

describe('OrdersBoard', () => {
  it('puts each order in its status column with its priority, quantity and due date', () => {
    const wrapper = mountBoard({ orders: [makeOrder(), makeOrder({ id: 2, orderNo: 'PO-2026-0002', status: 'in_progress', dueDate: '2099-03-08', overdue: true })] });
    const columns = wrapper.findAll('section.col');
    expect(columns.map((column) => column.find('h3').text())).toEqual(['Pending', 'In progress', 'On hold', 'Quality check', 'Completed']);
    expect(columns[0]!.find('.units').text()).toBe('1 order · 2,500 units');

    const pending = columns[0]!.find('.kcard');
    expect(pending.find('.km .pchip').text()).toBe('Priority 65 Medium');
    expect(pending.find('.km').text()).toContain('24 Mar, in 14 days');
    expect(columns[1]!.find('.km .lt').text()).toBe('2 days late');
  });

  it('gives cards the same Edit and Delete rules as table rows', async () => {
    const pending = makeOrder({ status: 'pending' });
    expect(cardIcons(mountBoard({ orders: [pending] }))).toEqual(['Edit PO-2026-0001']);
    expect(cardIcons(mountBoard({ orders: [pending], canDelete: true }))).toEqual(['Edit PO-2026-0001', 'Delete PO-2026-0001']);
    expect(cardIcons(mountBoard({ orders: [makeOrder({ status: 'on_hold' })], canDelete: true }))).toEqual(['Edit PO-2026-0001']);
    expect(cardIcons(mountBoard({ orders: [makeOrder({ status: 'completed', priority: null })], canDelete: true }))).toEqual([]);
    expect(mountBoard({ orders: [pending], canWrite: false, canDelete: true }).findAll('.kcard button.ic')).toHaveLength(0);

    const wrapper = mountBoard({ orders: [pending], canDelete: true });
    await wrapper.find('.kt button[aria-label="Edit PO-2026-0001"]').trigger('click');
    await wrapper.find('.kt button[aria-label="Delete PO-2026-0001"]').trigger('click');
    expect(wrapper.emitted('edit')).toEqual([[pending]]);
    expect(wrapper.emitted('remove')).toEqual([[pending]]);
  });

  it('shows one column at a time on a phone, picked from the tabs', async () => {
    const wrapper = mountBoard({ orders: [makeOrder({ status: 'in_progress' })] });
    const current = () => wrapper.find('section.col.cur h3').text();
    expect(current()).toBe('In progress');

    const tabs = wrapper.findAll('.ktab');
    expect(tabs.map((tab) => tab.text())).toEqual(['Pending0', 'In progress1', 'On hold0', 'Quality check0', 'Completed0']);
    await tabs[3]!.trigger('click');
    expect(current()).toBe('Quality check');
    expect(tabs[3]!.attributes('aria-pressed')).toBe('true');
  });
});
