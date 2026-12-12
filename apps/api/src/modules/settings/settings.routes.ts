import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { getShopTheme, updateShopTheme } from './settings.service.js';

export const publicSettingsRouter = Router();

publicSettingsRouter.get(
  '/settings/theme',
  asyncHandler(async (_req, res) => {
    res.json({ data: await getShopTheme() });
  }),
);

export const adminSettingsRouter = Router();

adminSettingsRouter.use(requireAuth, requireRole('admin'));

const actor = (req: { authUser?: { id: string; fullName: string } }) => ({
  userId: req.authUser!.id,
  role: 'admin' as const,
  label: req.authUser!.fullName,
});

adminSettingsRouter.patch(
  '/settings/theme',
  asyncHandler(async (req, res) => {
    res.json({ data: await updateShopTheme(req.body, actor(req)) });
  }),
);
