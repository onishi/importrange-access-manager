// Builds the extension into dist/.
// Usage: OAUTH_CLIENT_ID=xxx.apps.googleusercontent.com [EXTENSION_KEY=...] npm run build  (or put them in .env)
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';

// Load KEY=VALUE lines from .env (git-ignored) if present; real environment variables win.
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const watch = process.argv.includes('--watch');
const clientId = process.env.OAUTH_CLIENT_ID;
if (!clientId) console.warn('WARNING: OAUTH_CLIENT_ID is not set. Sign-in will not work. See docs/oauth-setup.md');

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

const entryPoints = ['src/background.ts', 'src/popup/popup.ts', 'src/poc/poc.ts'].filter(existsSync);
const ctx = await esbuild.context({
  entryPoints,
  outbase: 'src',
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'chrome116',
  sourcemap: watch ? 'inline' : false,
  logLevel: 'info',
});

const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
manifest.oauth2.client_id = clientId ?? 'MISSING_OAUTH_CLIENT_ID';
// Optional: a fixed public key keeps the extension ID stable when loading unpacked (needed for OAuth).
if (process.env.EXTENSION_KEY) manifest.key = process.env.EXTENSION_KEY;
writeFileSync('dist/manifest.json', JSON.stringify(manifest, null, 2));

cpSync('src/_locales', 'dist/_locales', { recursive: true });
for (const f of ['poc/poc.html', 'popup/popup.html', 'popup/popup.css']) {
  if (existsSync(`src/${f}`)) cpSync(`src/${f}`, `dist/${f}`);
}
if (existsSync('src/icons')) cpSync('src/icons', 'dist/icons', { recursive: true, filter: (f) => !f.endsWith('.svg') });

if (watch) await ctx.watch();
else {
  await ctx.rebuild();
  await ctx.dispose();
}
