const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middlewares/auth');
const c = require('../controller/Settings.Controller');

/**
 * @swagger
 * /api/settings:
 *   get: { tags: [Settings], summary: "Haftalik hisobot muddati (kun/soat/daqiqa, Asia/Tashkent)", security: [{ bearerAuth: [] }], responses: { '200': { description: OK } } }
 *   put: { tags: [Settings], summary: "Koordinator: hisobot muddatini sozlash", security: [{ bearerAuth: [] }], responses: { '200': { description: OK } } }
 */
router.get('/settings', protect, c.getSettings);
router.put('/settings', protect, authorize('coordinator'), c.updateSettings);
module.exports = router;
