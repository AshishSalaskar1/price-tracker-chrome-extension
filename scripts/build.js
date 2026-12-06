const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const crx3 = require('crx3');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const keyPath = path.join(root, 'key.pem');
const { version } = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const base = `price-compare-${version}`;

async function zip(out) {
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(out);
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(src, false);
    archive.finalize();
  });
}

(async () => {
  fs.rmSync(dist, { recursive: true, force: true });
  fs.mkdirSync(dist, { recursive: true });
  fs.cpSync(src, path.join(dist, 'unpacked'), { recursive: true });

  const zipPath = path.join(dist, `${base}.zip`);
  await zip(zipPath);
  console.log('zip :', zipPath);

  // key.pem is generated on first run and reused so the extension ID stays stable.
  if (!fs.existsSync(keyPath)) {
    const { privateKey } = require('crypto').generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    fs.writeFileSync(keyPath, privateKey);
  }
  await crx3([path.join(src, 'manifest.json')], {
    keyPath,
    crxPath: path.join(dist, `${base}.crx`),
  });
  console.log('crx :', path.join(dist, `${base}.crx`));
  console.log('dir :', path.join(dist, 'unpacked'));
})().catch((e) => { console.error(e); process.exit(1); });
