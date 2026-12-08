// Generates a key pair so the unpacked extension has a fixed ID (required by the OAuth client).
// Writes the private key to .extension-key.pem (git-ignored) and prints EXTENSION_KEY and the ID.
import { generateKeyPairSync, createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';

if (existsSync('.extension-key.pem')) {
  console.error('.extension-key.pem already exists; delete it first if you really want a new ID.');
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const der = publicKey.export({ type: 'spki', format: 'der' });
writeFileSync('.extension-key.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
const id = [...createHash('sha256').update(der).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16)))
  .join('');
console.log(`EXTENSION_KEY=${der.toString('base64')}`);
console.log(`Extension ID: ${id}`);
