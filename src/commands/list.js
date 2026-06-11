const { get } = require('../lib/apiClient');

async function list(options = {}) {
  const page = options.page ?? 1;
  if (page < 1) throw new Error('page must be >= 1');
  const pageSize = options.pageSize || 100;
  if (pageSize >= 200) throw new Error('page_size must be less than 200');

  return get('/resource/v0/records', {
    group_id: options.groupId !== undefined ? options.groupId : 0,
    page,
    page_size: pageSize,
    order_by: options.orderBy || 'created',
    order_type: options.orderType || 'desc',
  });
}

module.exports = { list };
