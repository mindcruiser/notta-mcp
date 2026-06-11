const { get } = require('../lib/apiClient');
const { encodeRecordId } = require('../lib/validation');

async function view(recordId) {
  return get(`/transcription/v0/file/records/${encodeRecordId(recordId)}/result`);
}

module.exports = { view };
