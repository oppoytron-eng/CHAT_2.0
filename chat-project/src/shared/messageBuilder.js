const { DELIMITER } = require('./constants');

function buildMessage(type, payload = {}) {
  return JSON.stringify({ type, ...payload }) + DELIMITER;
}

module.exports = { buildMessage };
