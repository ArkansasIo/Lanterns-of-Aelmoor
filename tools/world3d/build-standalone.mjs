/**
 * Builds the 3D world (world3d.html) as one self-contained HTML file with the script, tiles,
 * sprite sheets, font and gzipped world data all inlined, so it can be opened or shared as a
 * single file. Music is left out to keep it small.
 *
 *     npm run world3d:export   # refresh public/res/world3d/world3d.json from the game's maps
 *     npm run build:world3d    # writes dist-world3d/aelmoor-3d.html
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const tmp = resolve(root, 'dist-world3d/.build');
rmSync(tmp, { recursive: true, force: true });

await build({
    root,
    configFile: false,
    logLevel: 'warn',
    base: './',
    publicDir: false,
    define: { W3D_STANDALONE: 'true' },
    resolve: { alias: { '@': resolve(root, 'src') } },
    build: {
        outDir: tmp,
        emptyOutDir: true,
        modulePreload: false,
        chunkSizeWarningLimit: 2000,
        rolldownOptions: { input: { world3d: resolve(root, 'world3d.html') }, output: { codeSplitting: false } },
    },
});

const assets = resolve(tmp, 'assets');
const js = readdirSync(assets).filter((f) => f.endsWith('.js')).map((f) => readFileSync(resolve(assets, f), 'utf8')).join('\n');
const dataUrl = (file, mime) => `data:${mime};base64,${readFileSync(resolve(root, 'public/res', file)).toString('base64')}`;
const embed = {
    tiles: dataUrl('tiles.png', 'image/png'),
    npcs: dataUrl('npcs.png', 'image/png'),
    hero: dataUrl('hero.png', 'image/png'),
    font: dataUrl('dw-font.ttf', 'font/ttf'),
    world: gzipSync(readFileSync(resolve(root, 'public/res/world3d/world3d.json')), { level: 9 }).toString('base64'),
};

let html = readFileSync(resolve(tmp, 'world3d.html'), 'utf8');
html = html.replace(/<script type="module"[^>]*><\/script>/, '');
const boot = `<script>window.w3dEmbed = ${JSON.stringify(embed)};</script>\n<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>`;
html = html.replace('</body>', () => `${boot}\n</body>`);
mkdirSync(resolve(root, 'dist-world3d'), { recursive: true });
const out = resolve(root, 'dist-world3d/aelmoor-3d.html');
writeFileSync(out, html);
rmSync(tmp, { recursive: true, force: true });
console.log(`wrote ${out} (${(html.length / 1024 / 1024).toFixed(2)} MB)`);
