const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const ORDER_BY_VALUES = ['created', 'updated', 'name'];
const ORDER_TYPE_VALUES = ['asc', 'desc'];

function validateIdentifier(value, fieldName) {
  const normalized = String(value ?? '');
  if (!ID_PATTERN.test(normalized)) {
    throw new Error(`${fieldName} must be 1-128 characters and contain only letters, numbers, underscores, or hyphens.`);
  }
  return normalized;
}

function validateRecordId(recordId) {
  return validateIdentifier(recordId, 'record_id');
}

function encodeRecordId(recordId) {
  return encodeURIComponent(validateRecordId(recordId));
}

function validateGroupId(groupId) {
  if (groupId === undefined || groupId === null) return undefined;
  return validateIdentifier(groupId, 'group_id');
}

function validateOrderBy(orderBy) {
  const normalized = orderBy || 'created';
  if (!ORDER_BY_VALUES.includes(normalized)) {
    throw new Error(`order_by must be one of: ${ORDER_BY_VALUES.join(', ')}`);
  }
  return normalized;
}

function validateOrderType(orderType) {
  const normalized = orderType || 'desc';
  if (!ORDER_TYPE_VALUES.includes(normalized)) {
    throw new Error(`order_type must be one of: ${ORDER_TYPE_VALUES.join(', ')}`);
  }
  return normalized;
}

module.exports = {
  ID_PATTERN,
  ORDER_BY_VALUES,
  ORDER_TYPE_VALUES,
  encodeRecordId,
  validateGroupId,
  validateOrderBy,
  validateOrderType,
  validateRecordId,
};
