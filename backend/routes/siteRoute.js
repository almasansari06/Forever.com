import express from 'express';
import adminAuth from '../middleware/adminAuth.js';
import {
  getAdminSiteSettings,
  getSiteStatus,
  updateFilterVisibility,
  updateMaintenanceMode,
} from '../controllers/siteController.js';

const siteRouter = express.Router();

siteRouter.get('/status', getSiteStatus);
siteRouter.get('/admin/settings', adminAuth, getAdminSiteSettings);
siteRouter.post('/admin/maintenance', adminAuth, updateMaintenanceMode);
siteRouter.post('/admin/filter-visibility', adminAuth, updateFilterVisibility);

export default siteRouter;
