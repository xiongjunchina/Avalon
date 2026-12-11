# Local UI checks and previews

Screenshots, reports, logs and preview packages stay outside every Git working tree.
Node scripts use the platform temporary directory under `avalon-artifacts` by default.
Set `AVALON_ARTIFACTS_DIR` to another external directory when artifacts need to persist.
Repository paths and symlinks into any Git working tree are rejected.

The `*.browser.js` and `verify-*.mjs` files are Playwright function expressions.
The browser MCP supplies only `page` and cannot read Node environment variables, so
direct MCP calls use `/tmp/avalon-artifacts` with a separate directory per call.
Playwright creates the screenshot parent directories. To honor a configured external
directory, use the Node runner with an already available Playwright installation:

```sh
MINIGAME_PLAYWRIGHT_PATH=/absolute/path/to/playwright/index.mjs \
AVALON_ARTIFACTS_DIR=/tmp/avalon-artifacts \
node scripts/ui/run-browser-check.mjs apps/web/test/setup-c.browser.js --url=http://127.0.0.1:5174/
```

For Canvas preview builders and `scripts/ui/verify-*.mjs`, use the same
`AVALON_ARTIFACTS_DIR` for build and check. Builders print their external preview
location. Serve local previews with `npx vite --config scripts/ui/vite-artifacts.config.mjs --configLoader runner --port 6099`;
the standard production Vite configuration does not expose these files. For a direct
MCP check, first open the builder's `/@fs/.../index.html` or `fixtures.json` URL.

`generate-table-footprint.py` produces a gameplay geometry source file, so its
runtime output stays in the source tree. It is not a screenshot or report generator.
