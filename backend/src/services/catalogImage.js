// Admin catalog artwork is separate from guest-owned avatar assets.
const fs = require('node:fs');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);
const config = require('../config');
const { validateMagicBytesBuffer } = require('./imageService');

function catalogPath(id,season='fest_xmas_2027',write=false) {
  if(!require('./eventContextService').isChristmas(season))throw Error('Invalid season');
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new Error('Invalid avatar ID');
  const file=path.join(config.storageDir,'events','xmas',season.slice(-4),'avatars',id+'.webp');
  const legacy=path.join(config.storageDir,'xmas-'+season.slice(-4)+'-catalog-'+id+'.webp');
  return !write && !fs.existsSync(file) ? legacy : file;
}

async function storeCatalogImage(id, data, season) {
  const target = catalogPath(id,season,true);
  const parts = typeof data === 'string' && data.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!parts) throw new Error('Invalid image');
  const bytes = Buffer.from(parts[2], 'base64');
  validateMagicBytesBuffer(bytes, parts[1]);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const work = await fs.promises.mkdtemp(path.join(config.storageDir, '.catalog-'));
  try {
    const job = { inputPath: work+'/raw', out128: work+'/small', out256: work+'/preview' };
    await fs.promises.writeFile(job.inputPath, bytes, { mode: 0o600 });
    const { stdout } = await run('python3', [path.resolve(__dirname, '../../scripts/image_processor.py'), JSON.stringify(job)], { timeout: 15000 });
    if (!JSON.parse(stdout).ok) throw new Error('Invalid image');
    await fs.promises.rename(job.out256, target);
  } finally {
    await fs.promises.rm(work, { recursive: true, force: true });
  }
}
module.exports = { catalogPath, storeCatalogImage };
