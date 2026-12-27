import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// These Web modules are also imported by the Canvas client.
const dualClient = /^apps\/web\/src\/(api|audio-catalog|audio-events|avatar-catalog|brawl-roles|content-safety-copy|core-action-style|game-presentation|identity-presentation|roles|seat-status-layout|settings-summary|setup-roster|treasure-access)\.ts$/;

export function behaviorScope(paths) {
  const any = pattern => paths?.some(path => pattern.test(path));
  const all = !paths || any(/^(?:package(?:-lock)?\.json$|tsconfig.*\.json$|scripts\/ci\/|\.github\/workflows\/behavior\.yml$)/);
  const protocol = all || any(/^packages\/contracts\/src\/(?:index|brawl)\.ts$/);
  const shared = protocol || any(/^packages\/(?:game-core\/src\/|(?:game-core|contracts)\/package\.json$)/);
  const geometry = all || any(/^(?:packages\/contracts\/src\/table-layout\/|scripts\/ui\/generate-table-footprint\.py$)/);
  const clients = shared || geometry || any(/^packages\/contracts\/src\//);
  const web = clients || any(/^apps\/web\/(?:src|test|public)\/|^apps\/web\/(?:index\.html|package\.json|vite\.config\.ts)$/);
  const mini = clients || any(dualClient) || any(/^apps\/minigame\/(?:src\/|test\/|scripts\/|package\.json$)/);
  const core = shared || any(/^packages\/game-core\/test\//);
  const server = shared || any(/^apps\/server\/(?:src\/|test\/|migrations\/|package\.json$)/);
  const inviteProtocol = any(/^(?:packages\/contracts\/src\/room-join|apps\/minigame\/src\/screens\/lobby|apps\/server\/test\/room-invite-client\.test)\.ts$/);
  const postgres = protocol || inviteProtocol || any(/^apps\/server\/(?:migrations\/|src\/(?:app|store|db|index|accounts|admin|room-codes|special-management)\.ts$|test\/(?:helpers|game-helpers|room-lifecycle\.test|admin-cleanup\.test|ci-fixture|test-database-guard|game\.test|persistence\.test)\.ts$)/);
  const deploy = all || any(/^(?:scripts\/(?:update-ecs\.sh|configure-ecs-source\.py|deploy\/(?:update-ecs|ecs-source)\.test\.mjs)|deploy\/runtime-source-paths\.json)$/);
  return { typecheck: web || mini || core || server, core, web, mini, server, postgres, deploy };
}

export function changedPaths(base) {
  // A new branch or multi-commit push may lack the base object in a shallow
  // checkout. Run every protected suite instead of silently testing only HEAD.
  if (!/^[a-f0-9]{40}$/.test(base) || /^0+$/.test(base)) return null;
  try {
    return execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', base, 'HEAD'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = changedPaths(process.env.BASE_SHA);
  if (!paths) console.error('Base commit unavailable. Running all protected suites.');
  const scope = behaviorScope(paths);
  for (const [key, value] of Object.entries(scope)) console.log(`${key}=${value}`);
}
