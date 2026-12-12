import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import {
  getAdminShopSettings,
  getShopSettings,
  updateShopSettings,
} from './settings.service.js';

export const publicSettingsRouter = Router();

publicSettingsRouter.get(
  '/settings/public',
  asyncHandler(async (_req, res) => {
    res.json({ data: await getShopSettings() });
  }),
);

export const adminSettingsRouter = Router();

adminSettingsRouter.use(requireAuth, requireRole('admin'));

const actor = (req: { authUser?: { id: string; fullName: string } }) => ({
  userId: req.authUser!.id,
  role: 'admin' as const,
  label: req.authUser!.fullName,
});

adminSettingsRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    res.json({ data: await getAdminShopSettings() });
  }),
);

adminSettingsRouter.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    res.json({ data: await updateShopSettings(req.body, actor(req)) });
  }),
);

adminSettingsRouter.put(
  '/settings',
  asyncHandler(async (req, res) => {
    res.json({ data: await updateShopSettings(req.body, actor(req)) });
  }),
);
