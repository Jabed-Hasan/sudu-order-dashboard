import type { Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import sendResponse from '../../../utils/sendResponse.js';
import ApiError from '../../errors/ApiError.js';
import { OrderService } from './order.service.js';
import { OrderValidation } from './order.validation.js';

/** Controllers translate HTTP into service calls and back; no business rules live here. */

const parseId = (raw: string | string[] | undefined): number => {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw ApiError.badRequest('Invalid order id.', { id: 'Must be a positive whole number.' });
  return id;
};

const signedInUser = (req: Request) => {
  if (!req.user) throw ApiError.unauthorized();
  return req.user;
};

const getAllOrders = async (req: Request, res: Response) => {
  const query = OrderValidation.listQuery.parse(req.query);
  const result = await OrderService.getAllOrders(query);
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Orders retrieved successfully.', meta: result.meta, data: result.data });
};

const getOrderSummary = async (_req: Request, res: Response) => {
  const result = await OrderService.getOrderSummary();
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Order summary retrieved successfully.', data: result });
};

const getOrderChanges = async (_req: Request, res: Response) => {
  const result = await OrderService.getOrderChanges();
  res.set('Cache-Control', 'no-store');
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Change marker retrieved successfully.', data: result });
};

const getOrderById = async (req: Request, res: Response) => {
  const result = await OrderService.getOrderById(parseId(req.params.id));
  sendResponse(res, { statusCode: StatusCodes.OK, message: 'Order retrieved successfully.', data: result });
};

const createOrder = async (req: Request, res: Response) => {
  const result = await OrderService.createOrder(req.body, signedInUser(req));
  res.location(`${req.baseUrl}/${result.id}`);
  sendResponse(res, { statusCode: StatusCodes.CREATED, message: `Order ${result.orderNo} created.`, data: result });
};

const updateOrder = async (req: Request, res: Response) => {
  const result = await OrderService.updateOrder(parseId(req.params.id), req.body, signedInUser(req));
  sendResponse(res, { statusCode: StatusCodes.OK, message: `Order ${result.orderNo} updated.`, data: result });
};

const deleteOrder = async (req: Request, res: Response) => {
  const { version } = OrderValidation.deleteQuery.parse(req.query);
  const result = await OrderService.deleteOrder(parseId(req.params.id), version, signedInUser(req));
  sendResponse(res, { statusCode: StatusCodes.OK, message: `Order ${result.orderNo} deleted.`, data: result });
};

export const OrderController = { getAllOrders, getOrderSummary, getOrderChanges, getOrderById, createOrder, updateOrder, deleteOrder };
