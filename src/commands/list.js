const { get } = require('../lib/apiClient');
const {
  validateGroupId,
  validateOrderBy,
  validateOrderType,
} = require('../lib/validation');

async function list(options = {}) {
  const page = options.page ?? 1;
  if (!Number.isInteger(page) || page < 1) throw new Error('page must be an integer >= 1');
  const pageSize = options.pageSize || 100;
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize >= 200) {
    throw new Error('page_size must be an integer from 1 to 199');
  }

  return get('/resource/v0/records', {
    group_id: validateGroupId(options.groupId !== undefined ? options.groupId : '0'),
    page,
    page_size: pageSize,
    order_by: validateOrderBy(options.orderBy),
    order_type: validateOrderType(options.orderType),
  });
}

module.exports = { list };
