import { mount } from '@vue/test-utils';
import { describe, expect, it } from '@jest/globals';
import OrdersTable from '@/components/OrdersTable.vue';
import { makeOrder } from './fixtures';

const baseProps = {
  sortBy: 'priority' as const,
  sortOrder: 'desc' as const,
  loading: false,
  canWrite: true,
  canDelete: false,
  busyIds: new Set<number>(),
  selectedIds: [] as number[],
  searchTerm: '',
  today: '2099-03-10',
  filtered: false,
};

type Props = InstanceType<typeof OrdersTable>['$props'];
const mountTable = (props: Partial<Props> = {}) => mount(OrdersTable, { props: { ...baseProps, orders: [makeOrder()], ...props } });
const rowButtons = (wrapper: ReturnType<typeof mountTable>) => wrapper.findAll('tbody td.acts button:not(.ic)').map((button) => button.text());
const iconButtons = (wrapper: ReturnType<typeof mountTable>) => wrapper.findAll('tbody td.acts button.ic').map((button) => button.attributes('aria-label'));

describe('OrdersTable', () => {
  it('shows the required columns for each order', () => {
    const wrapper = mountTable();
    expect(wrapper.findAll('th').map((th) => th.text())).toEqual(['', 'Order ID', 'Product name', 'Quantity', 'Status', 'Due date', 'Priority', 'Actions']);

    const cells = wrapper.findAll('tbody td').map((td) => td.text());
    expect(cells.slice(1, 6)).toEqual(['PO-2026-0001', 'Hydraulic valve HV-12', '2,500 units', 'Pending', '24 Mar 2099in 14 days']);
  });

  it('offers the next steps the life cycle allows, leaving reject and cancel to the detail drawer', () => {
    expect(rowButtons(mountTable({ orders: [makeOrder({ status: 'pending' })] }))).toEqual(['Start', 'Hold']);
    expect(rowButtons(mountTable({ orders: [makeOrder({ status: 'in_progress' })] }))).toEqual(['Send to QC', 'Hold']);
    expect(rowButtons(mountTable({ orders: [makeOrder({ status: 'quality_check' })] }))).toEqual(['Pass QC', 'Rework']);
    expect(rowButtons(mountTable({ orders: [makeOrder({ status: 'cancelled', priority: null })] }))).toEqual(['Restore']);
  });

  it('emits the requested status change without opening the order', async () => {
    const order = makeOrder({ status: 'in_progress' });
    const wrapper = mountTable({ orders: [order] });
    await wrapper.findAll('tbody td.acts button').find((button) => button.text() === 'Send to QC')!.trigger('click');

    expect(wrapper.emitted('status')).toEqual([[order, 'quality_check']]);
    expect(wrapper.emitted('open')).toBeUndefined();
  });

  it('puts Edit on open orders and Delete on deletable ones, for the roles allowed', async () => {
    const pending = makeOrder({ status: 'pending' });
    expect(iconButtons(mountTable({ orders: [pending] }))).toEqual(['Edit PO-2026-0001']);
    expect(iconButtons(mountTable({ orders: [pending], canDelete: true }))).toEqual(['Edit PO-2026-0001', 'Delete PO-2026-0001']);
    expect(iconButtons(mountTable({ orders: [makeOrder({ status: 'in_progress' })], canDelete: true }))).toEqual(['Edit PO-2026-0001']);
    expect(iconButtons(mountTable({ orders: [makeOrder({ status: 'cancelled', priority: null })], canDelete: true }))).toEqual(['Delete PO-2026-0001']);

    const wrapper = mountTable({ orders: [pending], canDelete: true });
    await wrapper.find('button[aria-label="Edit PO-2026-0001"]').trigger('click');
    await wrapper.find('button[aria-label="Delete PO-2026-0001"]').trigger('click');
    expect(wrapper.emitted('edit')).toEqual([[pending]]);
    expect(wrapper.emitted('remove')).toEqual([[pending]]);
    expect(wrapper.emitted('open')).toBeUndefined();
  });

  it('opens an order from its row and selects rows with the checkboxes', async () => {
    const order = makeOrder();
    const wrapper = mountTable({ orders: [order] });
    await wrapper.find('tbody tr td.prod').trigger('click');
    expect(wrapper.emitted('open')).toEqual([[order]]);

    await wrapper.find('thead input[type=checkbox]').trigger('change');
    expect(wrapper.emitted('select')).toEqual([[[order.id]]]);
  });

  it('shows no write controls to read-only users', () => {
    const wrapper = mountTable({ canWrite: false });
    expect(rowButtons(wrapper)).toEqual([]);
    expect(wrapper.find('td.acts').text()).toBe('View only');
  });

  it('marks the sorted column for assistive technology and asks to re-sort on click', async () => {
    const wrapper = mountTable({ sortBy: 'dueDate', sortOrder: 'asc' });
    const due = wrapper.findAll('th').find((th) => th.text() === 'Due date')!;
    expect(due.attributes('aria-sort')).toBe('ascending');
    expect(wrapper.findAll('th').find((th) => th.text() === 'Priority')!.attributes('aria-sort')).toBeUndefined();

    await due.find('button').trigger('click');
    expect(wrapper.emitted('sort')).toEqual([['dueDate']]);
  });

  it('flags overdue orders and highlights search matches', () => {
    const wrapper = mountTable({ orders: [makeOrder({ dueDate: '2099-03-01', overdue: true })], searchTerm: 'valve' });
    expect(wrapper.find('.rel.late').text()).toBe('9 days late');
    expect(wrapper.find('.prod .mk').text()).toBe('valve');
  });

  it('explains an empty list, and offers to clear filters only when some are applied', async () => {
    const empty = mountTable({ orders: [] });
    expect(empty.text()).toContain('No production orders yet. Create the first one with New order.');

    const filtered = mountTable({ orders: [], filtered: true });
    expect(filtered.text()).toContain('No orders match these filters.');
    await filtered.find('tbody button').trigger('click');
    expect(filtered.emitted('clear')).toHaveLength(1);
  });
});
