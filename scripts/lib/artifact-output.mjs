import { mkdir, mkdtemp, realpath, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

// Render evidence and preview builds are local artifacts, never repository files.
async function canonicalPath(path) {
  try { return await realpath(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = dirname(path);
    if (parent === path) throw error;
    return join(await canonicalPath(parent), path.slice(parent.length));
  }
}

export async function assertExternalArtifactPath(path) {
  const target = await canonicalPath(resolve(path));
  for (let directory = target; ; directory = dirname(directory)) {
    try {
      await stat(join(directory, '.git'));
      throw Error('ARTIFACTS_INSIDE_GIT_WORKTREE: choose AVALON_ARTIFACTS_DIR outside every Git working tree');
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
    if (dirname(directory) === directory) break;
  }
  return target;
}

export async function artifactRoot() {
  const directory = await assertExternalArtifactPath(process.env.AVALON_ARTIFACTS_DIR || join(tmpdir(), 'avalon-artifacts'));
  await mkdir(directory, { recursive: true });
  return directory;
}

export async function artifactDirectory(name) {
  if (!name || isAbsolute(name) || name.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
    throw Error('ARTIFACT_DIRECTORY_NAME_INVALID');
  }
  const directory = await assertExternalArtifactPath(join(await artifactRoot(), name));
  await mkdir(directory, { recursive: true });
  return directory;
}

export async function artifactRunDirectory(name) {
  return mkdtemp(join(await artifactDirectory(name), 'run-'));
}
