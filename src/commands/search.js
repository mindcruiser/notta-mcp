const { get } = require('../lib/apiClient');

async function search(options = {}) {
  const page = options.page ?? 1;
  if (page < 1) throw new Error('page must be >= 1');

  if (!options.keyword) return [];
  const pageSize = options.pageSize || 100;
  if (pageSize >= 200) throw new Error('page_size must be less than 200');

  return get('/resource/v0/records/search', {
    keywords: options.keyword,
    filter_meeting_type: 'file',
    page,
    page_size: pageSize,
  });
}

module.exports = { search };
