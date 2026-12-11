import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { artifactDirectory, artifactRunDirectory, assertExternalArtifactPath } from '../lib/artifact-output.mjs';

// Example: AVALON_ARTIFACTS_DIR=/tmp/avalon-artifacts MINIGAME_PLAYWRIGHT_PATH=/path/to/playwright/index.mjs
// node scripts/ui/run-browser-check.mjs apps/web/test/setup-c.browser.js --url=http://127.0.0.1:5174/
const root = resolve(import.meta.dirname, '../..');
const script = resolve(process.argv[2] || '');
const scriptName = relative(root, script).replaceAll('\\', '/');
if (!/^(apps\/web\/test\/[^/]+\.browser\.js|scripts\/ui\/verify-[^/]+\.mjs)$/.test(scriptName)) {
  throw Error('Choose a retained web browser check or scripts/ui/verify-*.mjs');
}
const modulePath = process.env.MINIGAME_PLAYWRIGHT_PATH;
if (!modulePath) throw Error('Set MINIGAME_PLAYWRIGHT_PATH to an existing Playwright index.mjs; no dependency is installed by this runner');
const url = process.argv.find(value => value.startsWith('--url='))?.slice('--url='.length) || 'about:blank';
if (url !== 'about:blank' && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//.test(url)) throw Error('Browser checks require a local resource service');
const directory = await artifactRunDirectory('browser-checks/' + basename(script).replace(/\.(browser\.js|mjs)$/, ''));
const previewName = /remediation/.test(scriptName) ? 'ui-remediation' : 'real-practice-ui';
const artifacts = {
  previewDirectory: await artifactDirectory('previews/' + previewName),
  directory: async name => {
    const output = await assertExternalArtifactPath(resolve(directory, name));
    if (!output.startsWith(directory + '/')) throw Error('ARTIFACT_DIRECTORY_NAME_INVALID');
    await mkdir(output, { recursive: true });
    return output;
  },
};
const run = runInNewContext('(' + await readFile(script, 'utf8') + ')', { URL, console }, { filename: scriptName });
const { chromium } = await import(pathToFileURL(resolve(modulePath)).href);
const browser = await chromium.launch({ headless: true, ...(process.env.MINIGAME_CHROMIUM_PATH ? { executablePath: process.env.MINIGAME_CHROMIUM_PATH } : {}) });
try {
  const page = await browser.newPage();
  if (url !== 'about:blank') await page.goto(url);
  const result = await run(page, artifacts);
  await writeFile(join(directory, 'result.json'), JSON.stringify(result ?? null, null, 2) + '\n');
  console.log(JSON.stringify({ directory, result }, null, 2));
} catch (error) {
  await writeFile(join(directory, 'error.txt'), String(error.stack || error) + '\n');
  throw error;
} finally {
  await browser.close();
}
