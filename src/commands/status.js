const { get } = require('../lib/apiClient');
const { encodeRecordId } = require('../lib/validation');

const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

async function getStatus(recordId) {
  const data = await get(`/transcription/v0/file/records/${encodeRecordId(recordId)}/status`);
  return data;
}

async function waitForCompletion(recordId) {
  const safeRecordId = encodeRecordId(recordId);
  const start = Date.now();
  process.stdout.write('Waiting for transcription');

  while (Date.now() - start < POLL_TIMEOUT_MS) {
    const data = await get(`/transcription/v0/file/records/${safeRecordId}/status`);
    const status = data.status;

    if (status === 'Transcribed') {
      process.stdout.write(' Done!\n');
      return data;
    }
    if (status === 'Failed') {
      process.stdout.write('\n');
      throw new Error(`Transcription failed for record ${recordId}`);
    }

    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  throw new Error('Timed out after 10 minutes');
}

module.exports = { getStatus, waitForCompletion };
