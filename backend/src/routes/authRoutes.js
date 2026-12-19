const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { loginLimiter, sensitiveLimiter } = require('../middleware/rateLimiters');
const {
  bootstrapSchema,
  loginSchema,
  changePasswordSchema
} = require('../validators/authValidators');

const router = express.Router();

router.get('/bootstrap-status', authController.getBootstrapStatus);
router.post('/bootstrap', loginLimiter, validate(bootstrapSchema), authController.bootstrap);
router.post('/login', loginLimiter, validate(loginSchema), authController.login);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.patch(
  '/change-password',
  authenticate,
  sensitiveLimiter,
  validate(changePasswordSchema),
  authController.changePassword
);

module.exports = router;
