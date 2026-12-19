const { ValidationError } = require('../utils/errors');

function validate(schema, target = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }));
      return next(new ValidationError('Invalid request input', details));
    }
    req[target] = result.data;
    return next();
  };
}

module.exports = {
  validate
};
