const { get } = require('../lib/apiClient');

async function view(recordId) {
  if (!recordId) throw new Error('record_id is required');
  return get(`/transcription/v0/file/records/${recordId}/result`);
}

module.exports = { view };
