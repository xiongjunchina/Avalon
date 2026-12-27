import assert from 'node:assert/strict';
import test from 'node:test';
import { behaviorScope, changedPaths } from './behavior.mjs';

test('documentation skips runtime jobs and release scripts run only local release fixtures', () => {
  assert.ok(Object.values(behaviorScope(['docs/ecs-ip-https.md'])).every(value => !value));
  assert.deepEqual(behaviorScope(['scripts/update-ecs.sh']), {
    typecheck:false, core:false, web:false, mini:false, server:false, postgres:false, deploy:true,
  });
});

test('shared UI paths affect both clients without expanding to rules or server', () => {
  for (const file of ['packages/contracts/src/table-layout/footprint.ts', 'packages/contracts/src/role-descriptions.ts', 'apps/web/src/identity-presentation.ts']) {
    assert.deepEqual(behaviorScope([file]), {
      typecheck:true, core:false, web:true, mini:true, server:false, postgres:false, deploy:false,
    }, file);
  }
  assert.equal(behaviorScope(['apps/web/src/GamePanel.tsx']).mini, false);
  assert.equal(behaviorScope(['apps/minigame/src/screens/game.ts']).web, false);
});

test('rules cover both clients and server, while local changes stay local', () => {
  for (const path of ['packages/game-core/src/index.ts', 'packages/contracts/src/brawl.ts']) {
    assert.deepEqual(behaviorScope([path]), {
      typecheck:true, core:true, web:true, mini:true, server:true, postgres:path.includes('contracts/'), deploy:false,
    });
  }
  assert.deepEqual(behaviorScope(['apps/server/src/app.ts']), {
    typecheck:true, core:false, web:false, mini:false, server:true, postgres:true, deploy:false,
  });
  assert.equal(changedPaths('0'.repeat(40)), null);
  assert.equal(changedPaths(''), null);
  assert.ok(Object.values(behaviorScope(null)).every(Boolean));
  assert.ok(Object.values(behaviorScope(['.github/workflows/behavior.yml'])).every(Boolean));
});

test('only storage or protocol changes require the disposable database', () => {
  for (const path of ['apps/server/src/store.ts', 'apps/server/test/persistence.test.ts', 'apps/server/migrations/001.sql', 'packages/contracts/src/index.ts']) {
    assert.equal(behaviorScope([path]).postgres, true, path);
  }
  for (const path of ['apps/server/src/voice.ts', 'apps/web/src/main.tsx', 'packages/contracts/src/preference-mode.ts']) {
    assert.equal(behaviorScope([path]).postgres, false, path);
  }
});

test('cleanup and replay code require isolated database coverage', () => {
  for(const path of ['src/admin.ts','src/accounts.ts','test/admin-cleanup.test.ts','src/room-codes.ts','src/special-management.ts','test/room-lifecycle.test.ts'])
    assert.equal(behaviorScope(['apps/server/'+path]).postgres,true);
});

test('the WeChat invite request and its server contract run the isolated transfer test', () => {
  for (const path of ['packages/contracts/src/room-join.ts', 'apps/minigame/src/screens/lobby.ts', 'apps/server/test/room-invite-client.test.ts']) {
    assert.equal(behaviorScope([path]).postgres, true, path);
  }
  assert.equal(behaviorScope(['apps/minigame/src/ui/web-render.ts']).postgres, false);
});
