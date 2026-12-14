import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { waitFor } from './helpers';
import OrderFormDrawer from '@/components/OrderFormDrawer.vue';
import { useOrdersStore } from '@/stores/orders';
import { useUiStore } from '@/stores/ui';
import { makeOrder } from './fixtures';

const TODAY = '2099-03-10';

function setup(props: { order?: ReturnType<typeof makeOrder> } = {}) {
  const store = useOrdersStore();
  // The plant's date comes from the summary; pin it so date rules are deterministic.
  store.summary = { dueSoon: { overdue: {}, days: [{ date: TODAY, counts: {} }] } } as never;
  const ui = useUiStore();
  ui.form = props.order ? { mode: 'edit', order: props.order } : { mode: 'create' };
  const wrapper = mount(OrderFormDrawer, { props, attachTo: document.body });
  return { store, ui, wrapper };
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('OrderFormDrawer, creating', () => {
  it('shows the shared validation messages and sends nothing while fields are invalid', async () => {
    const { store, wrapper } = setup();
    const create = jest.spyOn(store, 'createOrder');
    await wrapper.find('#f-product').setValue('A');
    await wrapper.find('#f-qty').setValue('0');
    await wrapper.find('#f-due').setValue('2099-03-01');
    await wrapper.find('form').trigger('submit');

    expect(wrapper.find('#f-product-e').text()).toBe('Enter a product name of at least 2 characters.');
    expect(wrapper.find('#f-qty-e').text()).toBe('Quantity must be a whole number greater than 0.');
    expect(wrapper.find('#f-due-e').text()).toBe('Due date cannot be in the past.');
    expect(create).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('creates an order with a numeric quantity and closes', async () => {
    const { store, ui, wrapper } = setup();
    const create = jest.spyOn(store, 'createOrder').mockResolvedValue(makeOrder());
    await wrapper.find('#f-product').setValue('  Gearbox housing GH-3 ');
    await wrapper.findAll('.qchips button').find((button) => button.text() === '1,000')!.trigger('click');
    await wrapper.findAll('.qchips button').find((button) => button.text() === 'In 1 week')!.trigger('click');
    await wrapper.find('form').trigger('submit');
    await waitFor(() => expect(ui.form).toBeNull());

    expect(create).toHaveBeenCalledWith({ productName: 'Gearbox housing GH-3', quantity: 1000, dueDate: '2099-03-17' });
    wrapper.unmount();
  });

  it('previews the priority the order will get', async () => {
    const { wrapper } = setup();
    await wrapper.find('#f-qty').setValue('2500');
    await wrapper.find('#f-due').setValue('2099-03-24');
    expect(wrapper.find('.gauge').text()).toContain('Medium priority');
    wrapper.unmount();
  });
});

describe('OrderFormDrawer, editing', () => {
  it('fills in the order and sends only the fields that changed', async () => {
    const order = makeOrder({ version: 4 });
    const { store, wrapper } = setup({ order });
    const edit = jest.spyOn(store, 'editOrder').mockResolvedValue({ ...order, quantity: 3000 });

    expect((wrapper.find('#f-product').element as HTMLInputElement).value).toBe('Hydraulic valve HV-12');
    expect(wrapper.find('button[type=submit]').attributes('disabled')).toBeDefined(); // nothing changed yet

    await wrapper.find('#f-qty').setValue('3000');
    await wrapper.find('form').trigger('submit');
    expect(edit).toHaveBeenCalledWith(order, { quantity: 3000 });
    wrapper.unmount();
  });

  it('lets an overdue order keep its past due date but not move to another past date', async () => {
    const order = makeOrder({ dueDate: '2099-03-01', overdue: true });
    const { store, wrapper } = setup({ order });
    const edit = jest.spyOn(store, 'editOrder').mockResolvedValue(order);

    await wrapper.find('#f-due').setValue('2099-03-02');
    await wrapper.find('form').trigger('submit');
    expect(wrapper.find('#f-due-e').text()).toBe('Due date cannot be in the past.');

    await wrapper.find('#f-due').setValue('2099-03-01');
    await wrapper.find('#f-qty').setValue('10');
    await wrapper.find('form').trigger('submit');
    expect(edit).toHaveBeenCalledWith(order, { quantity: 10 });
    wrapper.unmount();
  });
});
