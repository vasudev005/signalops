const express = require('express');
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  createUserSchema,
  updateUserSchema,
  listUsersQuerySchema
} = require('../validators/userValidators');
const { ROLES } = require('../utils/constants');

const router = express.Router();

router.use(authenticate);

router.get('/engineers', userController.listEngineers);

router.get('/', authorize(ROLES.ADMIN, ROLES.MANAGER), validate(listUsersQuerySchema, 'query'), userController.listUsers);
router.post('/', authorize(ROLES.ADMIN), validate(createUserSchema), userController.createUser);
router.get('/:id', userController.getUserById);
router.patch('/:id', authorize(ROLES.ADMIN), validate(updateUserSchema), userController.updateUser);

module.exports = router;
