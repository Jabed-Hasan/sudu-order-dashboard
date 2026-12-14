import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { waitFor } from './helpers';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { makeOrder } from './fixtures';

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('ConfirmDialog', () => {
  it('asks for a reason before cancelling, then sends it with the change', async () => {
    const order = makeOrder();
    const store = useOrdersStore();
    const ui = useUiStore();
    ui.confirmation = { kind: 'status', order, to: 'cancelled' };
    const change = jest.spyOn(store, 'changeStatus').mockResolvedValue({ ...order, status: 'cancelled' });
    const wrapper = mount(ConfirmDialog, { props: { confirmation: ui.confirmation } });

    expect(wrapper.find('h2').text()).toBe('Cancel order PO-2026-0001?');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.find('#cf-reason-e').text()).toMatch(/Write a short reason/);
    expect(change).not.toHaveBeenCalled();

    await wrapper.find('#cf-reason').setValue('Customer withdrew the order.');
    await wrapper.find('form').trigger('submit');
    expect(change).toHaveBeenCalledWith(order, 'cancelled', { note: 'Customer withdrew the order.' });
    await waitFor(() => expect(ui.confirmation).toBeNull());
  });

  it('deletes only after confirmation and closes the open drawer', async () => {
    const order = makeOrder();
    const store = useOrdersStore();
    const ui = useUiStore();
    ui.detailId = order.id;
    ui.confirmation = { kind: 'delete', order };
    const remove = jest.spyOn(store, 'deleteOrder').mockResolvedValue(true);
    const wrapper = mount(ConfirmDialog, { props: { confirmation: ui.confirmation } });

    expect(wrapper.find('#cf-reason').exists()).toBe(false);
    await wrapper.find('form').trigger('submit');
    expect(remove).toHaveBeenCalledWith(order);
    await waitFor(() => expect(ui.detailId).toBeNull());
  });
});
