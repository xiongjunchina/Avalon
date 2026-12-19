import { createDecipheriv, createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const privacyPath = '/api/wechat/privacy';
const maxSkewSeconds = 300;
const bodyLimit = 16 * 1024;
const eventNames = z.enum(['user_authorization_revoke', 'user_authorization_cancellation', 'user_info_modified']);

export type WechatPrivacyEvent = {
  openid: string;
  eventId: string;
  createdAt: number;
  event: z.infer<typeof eventNames>;
  scopes: string[];
  revokeInfo: string;
  manualReview: boolean;
};

const configSchema = z.object({
  WECHAT_MINIGAME_APP_ID: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  WECHAT_PRIVACY_TOKEN: z.string().regex(/^[a-zA-Z0-9_-]{3,128}$/),
  WECHAT_PRIVACY_ENCODING_AES_KEY: z.string().regex(/^[a-zA-Z0-9+/]{43}$/),
});
const signature = z.string().regex(/^[a-fA-F0-9]{40}$/);
const query = z.object({
  timestamp: z.string().regex(/^\d{10}$/).refine(value =>
    Math.abs(Math.floor(Date.now() / 1000) - Number(value)) <= maxSkewSeconds),
  nonce: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
});
const challenge = query.extend({
  signature,
  echostr: z.string().regex(/^[a-zA-Z0-9_+=/-]{1,256}$/),
});
const delivery = query.extend({ encrypt_type: z.literal('aes'), msg_signature: signature });
const envelope = z.object({
  ToUserName: z.string().max(128).optional(),
  Encrypt: z.string().min(1).max(bodyLimit),
}).strict();

// WeChat requires SHA-1 over the sorted fields. Only the POST msg_signature covers Encrypt.
function validSignature(actual: string, ...parts: string[]) {
  const expected = createHash('sha1').update(parts.sort().join('')).digest();
  return timingSafeEqual(expected, Buffer.from(actual, 'hex'));
}

// https://developers.weixin.qq.com/minigame/dev/guide/base-ability/message-push.html
function decrypt(encrypted: string, key: Buffer, appId: string): unknown {
  const bytes = Buffer.from(encrypted, 'base64');
  if (!bytes.length || bytes.length % 32 !== 0 || bytes.toString('base64') !== encrypted) return null;
  const decipher = createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  // The platform pads to 32 bytes, not the AES block size used by Node's automatic padding.
  decipher.setAutoPadding(false);
  const plain = Buffer.concat([decipher.update(bytes), decipher.final()]);
  const padding = plain[plain.length - 1];
  if (padding < 1 || padding > 32 || !plain.subarray(-padding).equals(Buffer.alloc(padding, padding))) return null;
  const frame = plain.subarray(0, -padding);
  if (frame.length <= 20 + appId.length) return null;
  const end = 20 + frame.readUInt32BE(16);
  if (end + appId.length !== frame.length || !frame.subarray(end).equals(Buffer.from(appId))) return null;
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(frame.subarray(20, end)));
}

const eventHeader = z.object({ MsgType: z.literal('event'), Event: z.string().min(1).max(128) });
const privacyMessage = eventHeader.extend({
  Event: eventNames,
  OpenID: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  AppID: z.string(),
  CreateTime: z.number().int().positive().refine(value => value <= Math.floor(Date.now() / 1000) + maxSkewSeconds),
  RevokeInfo: z.unknown().optional(),
  PluginID: z.unknown().optional(),
  OpenPID: z.unknown().optional(),
});

// https://developers.weixin.qq.com/miniprogram/dev/server/event_push/platform/authorized_user_information_changes.html
// The minigame uses wx.chooseImage (14) only for avatars. Preserve the code to distinguish sources.
const revocationScopes = new Map<string, string[]>([
  ['6', ['nickname', 'avatar']], ['14', ['avatar']], ['19', ['nickname']], ['20', ['avatar']],
]);

function normalize(message: z.infer<typeof privacyMessage>): WechatPrivacyEvent {
  const { AppID, OpenID, Event, CreateTime, RevokeInfo, PluginID, OpenPID } = message;
  const plugin = [PluginID, OpenPID].some(value => value !== undefined && value !== '');
  const revokeInfo = typeof RevokeInfo === 'string' && /^\d{1,3}$/.test(RevokeInfo) ? RevokeInfo : 'unknown';
  const scopes = !plugin && Event === 'user_authorization_revoke' ? revocationScopes.get(revokeInfo) : undefined;
  // The event has no MsgId. Delivery nonces, signatures and encryption randomness change on retries.
  const eventId = createHash('sha256').update(JSON.stringify([
    AppID, OpenID, Event, CreateTime, RevokeInfo, PluginID || '', OpenPID || '',
  ])).digest('hex');
  return {
    openid: OpenID, eventId, event: Event, createdAt: CreateTime, revokeInfo,
    scopes: scopes ? [...scopes] : [], manualReview: !scopes,
  };
}

/** The receiver must commit the unique eventId and its effect together before resolving. */
export function registerWechatPrivacy(
  app: FastifyInstance,
  receive: (event: WechatPrivacyEvent) => Promise<void>,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const config = configSchema.safeParse(env).data;
  const key = config && Buffer.from(config.WECHAT_PRIVACY_ENCODING_AES_KEY + '=', 'base64');

  app.get(privacyPath, { exposeHeadRoute: false, logLevel: 'silent' }, async (request, reply) => {
    if (!config) return reply.code(503).send();
    const params = challenge.safeParse(request.query).data;
    if (!params || !validSignature(params.signature, config.WECHAT_PRIVACY_TOKEN, params.timestamp, params.nonce)) {
      return reply.code(403).send();
    }
    return reply.type('text/plain').send(params.echostr);
  });

  app.post(privacyPath, { bodyLimit, logLevel: 'silent' }, async (request, reply) => {
    if (!config || !key) return reply.code(503).send();
    const params = delivery.safeParse(request.query).data;
    const body = envelope.safeParse(request.body).data;
    if (!params || !body || !validSignature(params.msg_signature, config.WECHAT_PRIVACY_TOKEN,
      params.timestamp, params.nonce, body.Encrypt)) return reply.code(403).send();

    let event: WechatPrivacyEvent;
    try {
      const message = decrypt(body.Encrypt, key, config.WECHAT_MINIGAME_APP_ID);
      const header = eventHeader.safeParse(message).data;
      if (!header) return reply.code(400).send();
      // This URL may also receive the platform's debug_demo and other non-privacy events.
      if (!eventNames.safeParse(header.Event).success) return reply.type('text/plain').send('success');
      const data = privacyMessage.safeParse(message).data;
      if (!data || data.AppID !== config.WECHAT_MINIGAME_APP_ID) return reply.code(400).send();
      event = normalize(data);
    } catch {
      return reply.code(400).send();
    }
    try {
      await receive(event);
    } catch {
      return reply.code(503).send();
    }
    return reply.type('text/plain').send('success');
  });
}
