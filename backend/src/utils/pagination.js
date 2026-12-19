function parsePagination(query = {}, defaults = {}) {
  const defaultLimit = defaults.limit || 20;
  const maxLimit = defaults.maxLimit || 100;

  let page = Number.parseInt(query.page, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;

  let limit = Number.parseInt(query.limit, 10);
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;

  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

function buildPaginationMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1
  };
}

function parseSort(querySort, allowedFields = ['createdAt'], defaultSort = { createdAt: -1 }) {
  if (!querySort || typeof querySort !== 'string') {
    return defaultSort;
  }
  const desc = querySort.startsWith('-');
  const field = desc ? querySort.slice(1) : querySort;
  if (!allowedFields.includes(field)) {
    return defaultSort;
  }
  return { [field]: desc ? -1 : 1 };
}

module.exports = {
  parsePagination,
  buildPaginationMeta,
  parseSort
};
