import { mergeConfig, searchForWorkspaceRoot } from 'vite';
import webConfig from '../../apps/web/vite.config.ts';
import { artifactRoot, artifactDirectory } from '../lib/artifact-output.mjs';

// Local preview only; --configLoader runner also avoids a temporary config bundle.
// External previews are not included in production Vite/Caddy builds.
export default mergeConfig(webConfig, {
  cacheDir: await artifactDirectory('cache/vite'),
  server: { fs: { allow: [searchForWorkspaceRoot(process.cwd()), await artifactRoot()] } },
});
