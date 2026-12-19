const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/stats', dashboardController.getStats);
router.get('/trends', dashboardController.getTrends);

module.exports = router;
