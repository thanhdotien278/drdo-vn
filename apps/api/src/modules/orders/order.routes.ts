import { Router, type NextFunction, type Request, type Response } from 'express';
import { getAuthUser, optionalAuth, requireAuth } from '../../middleware/requireAuth.js';
import { orderCreateRateLimiter, orderLookupRateLimiter } from '../../middleware/rateLimit.js';
import { requireRole } from '../../middleware/requireRole.js';
import { ApiError } from '../../utils/apiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  cancelCustomerOrder,
  cancelLookupOrder,
  checkout,
  getOrderDetail,
  listOrders,
  lookupPublicOrder,
  previewOrder,
} from './order.service.js';

/**
 * Stories 3.3–3.5 — Guest & Customer checkout/preview and Customer order APIs.
 * Staff accounts (employee/admin) are blocked from placing orders (403).
 * Customers get their own orders only; there is intentionally no customer-facing
 * status or payment mutation route (FR-06.9, FR-13.6).
 */
export const orderRouter = Router();

function requireGuestOrCustomer(req: Request, _res: Response, next: NextFunction): void {
  if (req.authUser && !req.authUser.roles.includes('customer')) {
    next(ApiError.forbidden('Tài khoản của bạn không có quyền thực hiện thao tác này'));
    return;
  }
  next();
}

orderRouter.post(
  '/orders',
  optionalAuth,
  requireGuestOrCustomer,
  orderCreateRateLimiter,
  asyncHandler(async (req, res) => {
    res.status(201).json({ data: await checkout(req.authUser ?? null, req.body, req.get('Idempotency-Key')) });
  }),
);

orderRouter.post(
  '/orders/preview',
  optionalAuth,
  requireGuestOrCustomer,
  asyncHandler(async (req, res) => {
    res.json({ data: await previewOrder(req.authUser ?? null, req.body) });
  }),
);

orderRouter.post(
  '/orders/lookup',
  orderLookupRateLimiter,
  asyncHandler(async (req, res) => {
    res.json({ data: await lookupPublicOrder(req.body) });
  }),
);

orderRouter.post(
  '/orders/lookup/cancel',
  orderLookupRateLimiter,
  asyncHandler(async (req, res) => {
    res.json({ data: await cancelLookupOrder(req.body) });
  }),
);

orderRouter.get(
  '/orders',
  requireAuth,
  requireRole('customer'),
  asyncHandler(async (req, res) => {
    const { items, meta } = await listOrders(getAuthUser(req).id, req.query);
    res.json({ data: items, meta });
  }),
);

orderRouter.post(
  '/orders/:orderNo/cancel',
  requireAuth,
  requireRole('customer'),
  asyncHandler(async (req, res) => {
    res.json({
      data: await cancelCustomerOrder(getAuthUser(req), req.params.orderNo, req.body),
    });
  }),
);

orderRouter.get(
  '/orders/:orderNo',
  requireAuth,
  requireRole('customer'),
  asyncHandler(async (req, res) => {
    res.json({ data: await getOrderDetail(getAuthUser(req).id, req.params.orderNo) });
  }),
);
