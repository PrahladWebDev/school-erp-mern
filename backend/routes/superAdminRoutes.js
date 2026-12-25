'use strict';

const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/superAdminController');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const { limitDemoAdmin } = require('../utils/demoScope');
const billing = require('../controllers/billingController');
const auditMiddleware = require('../middleware/auditMiddleware');
const { validate, SCHEMAS } = require('../middleware/validateMiddleware');

router.use(protect, restrictTo('super_admin'), limitDemoAdmin, auditMiddleware);

router.get('/dashboard', ctrl.getDashboard);
router.get('/schools', ctrl.getAllSchools);
router.post('/schools', validate(SCHEMAS.createSchool), ctrl.createSchool);
router.get('/schools/:id', ctrl.getSchoolById);
router.put('/schools/:id', ctrl.updateSchool);
router.patch('/schools/:id/status', ctrl.updateSchoolStatus);
router.post('/schools/:id/reset-admin', ctrl.resetSchoolAdmin);
router.get('/platform-info', billing.getPlatformInfo);
router.put('/platform-info', billing.savePlatformInfo);
router.put('/schools/:id/subscription', ctrl.updateSubscription);
router.get('/users', ctrl.getAllUsers);
router.get('/audit-logs', ctrl.getAuditLogs);
router.post('/sync-stats', ctrl.syncAllStats);
router.get('/cache-status', ctrl.getCacheStatus);
router.delete('/cache', ctrl.clearAllCache);
router.delete('/schools/:id/cache', ctrl.clearSchoolCache);
router.post('/migrate-db-uris', ctrl.migrateAllDbUris);

router.get('/billing', billing.getOverview);
router.get('/billing/invoices', billing.listInvoices);
router.get('/billing/invoices/:number', billing.getInvoicePdf);
router.put('/billing/plans/:id', billing.updatePlan);
router.post('/schools/:id/renew', billing.renewSchool);
router.put('/schools/:id/end-date', billing.setEndDate);

module.exports = router;
