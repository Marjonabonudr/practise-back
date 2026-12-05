const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/auth');
const c = require('../controller/Home.Controller');

/**
 * @swagger
 * /api/home:
 *   get: { tags: [Home], summary: "Rolga mos bosh ekran (mentor: tasdiq kutilayotganlar; amaliyotchi: bugungi qayd va hisobot muddati)", security: [{ bearerAuth: [] }], responses: { '200': { description: OK } } }
 */
router.get('/home', protect, c.getHome);
module.exports = router;
