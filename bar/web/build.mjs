import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';

const url = process.env.BAR_SUPABASE_URL;
const key = process.env.BAR_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key || new URL(url).protocol !== 'https:' || !key.startsWith('sb_publishable_')) {
  throw new Error('Set BAR_SUPABASE_URL and BAR_SUPABASE_PUBLISHABLE_KEY (publishable key).');
}
await mkdir('dist', { recursive: true });
await Promise.all([
  build({
    entryPoints: ['web/app.mjs'],
    bundle: true,
    outfile: 'dist/app.js',
    format: 'esm',
    define: { BAR_URL: JSON.stringify(url), BAR_KEY: JSON.stringify(key) },
  }),
  ...['index.html', 'style.css', 'republica.png'].map(file => copyFile('web/' + file, 'dist/' + file)),
]);
