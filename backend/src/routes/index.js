const express = require('express');
const authRoutes = require('./authRoutes');
const organizationRoutes = require('./organizationRoutes');
const userRoutes = require('./userRoutes');
const serviceRoutes = require('./serviceRoutes');
const alertRoutes = require('./alertRoutes');
const incidentRoutes = require('./incidentRoutes');
const escalationPolicyRoutes = require('./escalationPolicyRoutes');
const escalationActionRoutes = require('./escalationActionRoutes');
const notificationRoutes = require('./notificationRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const activityRoutes = require('./activityRoutes');
const healthRoutes = require('./healthRoutes');

// Ensure cross-service hooks are registered when routes initialize
require('../services/incidentService');
require('../services/notificationService');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/organizations', organizationRoutes);
router.use('/users', userRoutes);
router.use('/services', serviceRoutes);
router.use('/alerts', alertRoutes);
router.use('/incidents', incidentRoutes);
router.use('/escalation-policies', escalationPolicyRoutes);
router.use('/escalations', escalationActionRoutes);
router.use('/notifications', notificationRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/activity-logs', activityRoutes);

module.exports = router;
