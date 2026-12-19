import { createCipheriv, createHash, randomBytes } from 'node:crypto';

export const path = '/api/wechat/privacy';
const key = randomBytes(32);
export const env = {
  WECHAT_MINIGAME_APP_ID: 'wx-local-test-only',
  WECHAT_PRIVACY_TOKEN: randomBytes(16).toString('hex'),
  WECHAT_PRIVACY_ENCODING_AES_KEY: key.toString('base64').slice(0, -1),
};
export const timestamp = Math.floor(Date.now() / 1000);
export const revoke = {
  AppID: env.WECHAT_MINIGAME_APP_ID, OpenID: 'fixture-user', FromUserName: 'platform-sender',
  MsgType: 'event', Event: 'user_authorization_revoke', CreateTime: timestamp, RevokeInfo: '6',
};

export function sign(...fields: string[]) {
  return createHash('sha1').update([env.WECHAT_PRIVACY_TOKEN, ...fields].sort().join('')).digest('hex');
}

export function encrypted(message: unknown, appId = env.WECHAT_MINIGAME_APP_ID, invalidate?: (frame: Buffer) => void) {
  const json = Buffer.from(JSON.stringify(message));
  const frame = Buffer.concat([randomBytes(16), Buffer.alloc(4), json, Buffer.from(appId)]);
  frame.writeUInt32BE(json.length, 16);
  const padding = 32 - frame.length % 32;
  const padded = Buffer.concat([frame, Buffer.alloc(padding, padding)]);
  invalidate?.(padded);
  const cipher = createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]).toString('base64');
}

export function delivery(Encrypt: string, time = timestamp) {
  const nonce = randomBytes(8).toString('hex');
  const query = {
    timestamp: String(time), nonce, encrypt_type: 'aes',
    msg_signature: sign(String(time), nonce, Encrypt),
    // These are outside the authenticated body and must never determine which player is affected.
    openid: 'untrusted-query-user', signature: sign(String(time), nonce),
  };
  return { method: 'POST' as const, url: path, query, payload: { Encrypt, ToUserName: 'fixture-app' } };
}
