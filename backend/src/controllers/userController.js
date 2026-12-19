const userService = require('../services/userService');
const { sendSuccess } = require('../utils/response');

async function listUsers(req, res, next) {
  try {
    const result = await userService.listUsers(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Users retrieved',
      data: result
    });
  } catch (err) {
    return next(err);
  }
}

async function createUser(req, res, next) {
  try {
    const user = await userService.createUser({
      organizationId: req.organizationId,
      actor: req.user,
      payload: req.body
    });
    return sendSuccess(res, {
      statusCode: 201,
      message: 'User created successfully',
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

async function getUserById(req, res, next) {
  try {
    const user = await userService.getUserById({
      organizationId: req.organizationId,
      userId: req.params.id
    });
    return sendSuccess(res, {
      message: 'User retrieved',
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const user = await userService.updateUser({
      organizationId: req.organizationId,
      actor: req.user,
      userId: req.params.id,
      payload: req.body
    });
    return sendSuccess(res, {
      message: 'User updated successfully',
      data: { user }
    });
  } catch (err) {
    return next(err);
  }
}

async function listEngineers(req, res, next) {
  try {
    const engineers = await userService.listEngineers(req.organizationId, req.query);
    return sendSuccess(res, {
      message: 'Engineers retrieved',
      data: { items: engineers }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listUsers,
  createUser,
  getUserById,
  updateUser,
  listEngineers
};
