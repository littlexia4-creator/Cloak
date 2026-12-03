const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { MAX_COMBINED_IMAGE_LENGTH, isSolutionTurn, totalImageLength } = require('./build/solution-data');

async function saveRecord(directory, input) {
  const id = input?.id || crypto.randomUUID();
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid record identifier.');
  const turns = input?.turns;
  if (!Array.isArray(turns) || !turns.length || turns.length > 21 || !turns.every(isSolutionTurn)) throw new Error('Cannot save an invalid solution record.');
  const images = turns.flatMap(turn => turn.images);
  if (images.length > 25 || totalImageLength(images) > MAX_COMBINED_IMAGE_LENGTH) throw new Error('Solution record is too large to save.');
  await fs.mkdir(directory, { recursive: true });
  const target = path.join(directory, `${id}.json`);
  const temporary = path.join(directory, `${id}.${crypto.randomUUID()}.tmp`);
  const record = { version: 1, id, updatedAt: new Date().toISOString(), turns };
  try {
    await fs.writeFile(temporary, JSON.stringify(record, null, 2), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, target);
  } catch (error) {
    await fs.unlink(temporary).catch(() => {});
    throw error;
  }
  return { id };
}

module.exports = { saveRecord };
