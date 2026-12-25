import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings, normalizeBrawlSettings, type RoomView } from '@avalon/contracts';
import { canChooseRoles, lobbyScreen } from '../src/screens/lobby.js';
import { settingsScreen } from '../src/screens/settings.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';

const settings = { ...defaultBrawlSettings, rolePreferenceEnabled: true, brawlPhantomVisionEnabled: true };
const user = { id: 'one', nickname: '行者' };
const room: RoomView = {
  id: 'waiting', code: '123456', version: 1, hostId: user.id, viewerId: user.id, phase: 'waiting',
  settings, acceptingNewMembers: false, members: [{ ...user, seat: 1, ready: false, online: true }],
};

test('role preference and phantom vision are safely sunset and removed from settings and lobby', () => {
  // normalizeBrawlSettings always disables rolePreferenceEnabled and brawlPhantomVisionEnabled
  const normalized = normalizeBrawlSettings({
    ...defaultBrawlSettings,
    rolePreferenceEnabled: true,
    brawlPhantomVisionEnabled: true,
  });
  assert.equal(normalized.rolePreferenceEnabled, false);
  assert.equal(normalized.brawlPhantomVisionEnabled, false);

  // canChooseRoles always returns false
  assert.equal(canChooseRoles(room, user.id), false);

  // settings screen does not expose rolePreferenceEnabled or preferenceMode or brawlPhantomVisionEnabled
  const rows = settingsScreen(settings).rows;
  assert.equal(rows.find(r => r.id === 'rolePreferenceEnabled'), undefined);
  assert.equal(rows.find(r => r.id === 'preferenceMode'), undefined);
  assert.equal(rows.find(r => r.id === 'brawlPhantomVisionEnabled'), undefined);

  // lobby screen never renders rolePreferences button
  const viewport = { width: 393, height: 844, top: 42, bottom: 12 };
  const layout = layoutWebScreen(lobbyScreen(room, user), viewport);
  assert.equal(layout.nodes.some(n => n.id === 'rolePreferences'), false);
});
