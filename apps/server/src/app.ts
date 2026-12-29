import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import rateLimit from '@fastify/rate-limit';
import { createHash, randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { z } from 'zod';
import { commandSchema, dedicatedRoomSchema, specialCodeSchema, roomPasswordSchema, nicknameSchema, profileSchema, presetSchema, settingsSchema, type ServerMessage, type User } from '@avalon/contracts';
import { DomainError, PostgresStore } from './store.js';
import { SpecialManagement } from './special-management.js';
import { Accounts, historyQuery } from './accounts.js';
import { generateVoiceToken, uuidToRtcUid } from './agora.js';
import { FriendsService } from './friends.js';
import { AdminService } from './admin.js';
import { listFields, samples, type Order } from '../../../packages/contracts/src/admin-order.js';
import { AnalyticsReader } from './analytics-query.js';
import { PrivacyService, selfPrivacy, adminPrivacy, reviewPrivacy } from './privacy.js';
import { registerWechatPrivacy } from './wechat-privacy.js';
import { exchangeWechatCode, loginWithWechatCode } from './wechat-auth.js';
import { issueWechatVoiceTicket, WechatVoicePresence } from './wechat-voice.js';
import { MiniGameTickets, bearerToken, requestOriginAllowed } from './minigame-session.js';
import { LoginAttempts } from './passphrases.js';
import { WebHandoffs } from './web-handoff.js';
import { ContentSafety } from './content-safety.js';
import { createContentSafety } from './content-safety-config.js';

export async function buildApp(options: { store: PostgresStore; origin?: string; secure?: boolean; trustProxy?: boolean; heartbeatMs?: number; maintenanceMs?: number; contentSafety?: ContentSafety }) {
  const { store }=options;
  const accounts=new Accounts(store);
  const special=new SpecialManagement(store);
  const friendsService=new FriendsService(store);
  const adminService=new AdminService(store);
  const origin=options.origin??'http://localhost:5173';
  const safety=options.contentSafety??createContentSafety(store.pool,origin);
  await safety.initialize();
  const app=Fastify({logger:false,bodyLimit:131072,trustProxy:options.trustProxy ? (_address, hop) => hop === 0 : false});
  // One active server per database schema. Never rebuild presence underneath another server.
  const owner=await store.pool.connect();
  const lock=(await owner.query("SELECT pg_try_advisory_lock(hashtext(current_schema() || ':server')) AS acquired")
    .catch(err=>{owner.release(true);throw err;})).rows[0].acquired;
  if(!lock) { owner.release(); throw new Error('Another Avalon server owns this database.'); }
  let storageHealthy=true,closing=false;
  let signalOwnershipLoss!:()=>void;
  const ownershipLost = new Promise<void>(resolve=>{signalOwnershipLoss=resolve;});
  type Connection={socket:WebSocket;roomId:string;id:string;alive:boolean;token:string; userId:string};
  const connections=new Map<string,Connection>();
  const miniGameTickets=new MiniGameTickets(store.now);
  const webHandoffs=new WebHandoffs(store.now);
  const loginAttempts=new LoginAttempts(store.now);
  const wechatVoiceEnabled=process.env.WECHAT_MINIGAME_VOICE_ENABLED==='true';
  const voicePresence=new WechatVoicePresence(store.now);
  const tasks=new Set<Promise<unknown>>();
  const queues=new Map<string,Promise<unknown>>();
  function track<T>(p:Promise<T>):Promise<T> { tasks.add(p); void p.finally(()=>tasks.delete(p)).catch(()=>{}); return p; }
  function serial<T>(key:string,fn:()=>Promise<T>):Promise<T> {
    const p=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(fn);
    queues.set(key,p); track(p);
    void p.finally(()=>{if(queues.get(key)===p) queues.delete(key);}).catch(()=>{}); return p;
  }
  const send=(socket:WebSocket,data:ServerMessage)=>{if(socket.readyState===1) socket.send(JSON.stringify(safety.sanitize(data)));};
  function storageFailure() {
    if(!storageHealthy || closing)return;
    storageHealthy=false;
    signalOwnershipLoss();
    for(const c of connections.values()) {send(c.socket,{type:'error',error:'SERVICE_UNAVAILABLE'});c.socket.close(1013,'Service unavailable');}
  }
  owner.on('error',storageFailure);
  owner.on('end',storageFailure);
  try { await store.recoverPresence(); await store.maintain(); }
  catch(err) { owner.release(true); throw err; }
  const queuedBroadcasts = new Set<string>();
  const publish=(roomId:string)=>{
    // Collapse waiting broadcasts, never drop a change committed during a read.
    if(closing||!storageHealthy||queuedBroadcasts.has(roomId))return;
    queuedBroadcasts.add(roomId);
    void serial(`broadcast:${roomId}`,async()=>{
      queuedBroadcasts.delete(roomId);
      if(closing||!storageHealthy)return;
      const recipients=[...connections.values()].filter(c=>c.roomId===roomId&&c.socket.readyState===1);
      if(!recipients.length)return;
      const views=await store.broadcastViews(roomId,recipients);
      if(closing||!storageHealthy)return;
      for(const [i,c] of recipients.entries()) {
        // Revocation applies to passive recipients too, not only their next command.
        // A failed recipient must never prevent the rest of the room from updating.
        if(connections.get(c.userId)!==c||c.socket.readyState!==1)continue;
        try {
          const room=views[i];
          if(room instanceof DomainError)throw room;
          send(c.socket,room?{type:'snapshot',room}:{type:'roomClosed'});
          if(!room)c.socket.close(1000,'Room closed');
        } catch(err) {
          const error=err instanceof DomainError?err.code:'SERVICE_UNAVAILABLE';
          send(c.socket,{type:'error',error});
          if(error==='UNAUTHENTICATED'||error==='USER_BANNED'||error==='PASSPHRASE_CHANGE_REQUIRED')c.socket.close(4003,'Session expired');
        }
      }
    }).catch(()=>{
      for(const c of connections.values())if(c.roomId===roomId)send(c.socket,{type:'error',error:'SERVICE_UNAVAILABLE'});
    });
  };
  // Deadlines are durable; timers are only wake-ups and are reconstructed after restart.
  const dealTimers=new Map<string,ReturnType<typeof setTimeout>>();
  function scheduleDeal(roomId:string,deadline:string,retry=false) {
    if(closing||!storageHealthy||!Number.isFinite(Date.parse(deadline)))return;
    clearTimeout(dealTimers.get(roomId));
    const delay=retry?1000:Math.max(0,Date.parse(deadline)-store.now());
    const timer=setTimeout(()=>{
      dealTimers.delete(roomId);
      track((async()=>{
        if(closing||!storageHealthy)return;
        try {
          const release=await store.releaseDeal(roomId);
          if(release.changed)publish(roomId);
          if(release.deadline)scheduleDeal(roomId,release.deadline);
        } catch {
          for(const c of connections.values())if(c.roomId===roomId)send(c.socket,{type:'error',error:'SERVICE_UNAVAILABLE'});
          scheduleDeal(roomId,deadline,true);
        }
      })());
    },delay);
    timer.unref();dealTimers.set(roomId,timer);
  }
  try { for(const deal of await store.pendingDeals())scheduleDeal(deal.roomId,deal.deadline); }
  catch(err) { owner.release(true);throw err; }
  await app.register(cookie);
  await app.register(rateLimit,{max:240,timeWindow:'1 minute'});
  await app.register(websocket,{options:{maxPayload:8192}});
  const setSession=(reply:FastifyReply,token:string)=>reply.setCookie('avalon_session',token,{httpOnly:true,sameSite:'strict',secure:options.secure??false,path:'/',maxAge:30*86400});
  const authenticate=async(req:FastifyRequest,reply?:FastifyReply,allowPending=false)=>{
    const bearer=bearerToken(req.headers.authorization);
    const token=bearer??req.cookies.avalon_session;
    const user=await store.authenticate(token,!!reply,allowPending);
    const expectedUserId=req.headers['x-avalon-user'];
    if(expectedUserId!==undefined&&expectedUserId!==user.id)throw new DomainError('SESSION_IDENTITY_CHANGED',409);
    if(reply&&!bearer)setSession(reply,token!); return user;
  };
  const privacy=new PrivacyService(store,serial,({userId,images})=>{
    safety.forgetImages(images);
    voicePresence.forget(userId);
    webHandoffs.forget(userId);
    const conn=connections.get(userId);
    if(conn){send(conn.socket,{type:'error',error:'UNAUTHENTICATED'});conn.socket.close(4003,'Session expired');}
  });
  // A queued write must authenticate again after an earlier deletion revoked its session.
  const privateWrite=async<T>(req:FastifyRequest,reply:FastifyReply,fn:(user:User)=>Promise<T>)=>{
    const user=await authenticate(req);
    return privacy.write(user.id,async()=>fn(await authenticate(req,reply)));
  };
  const safetyActor=(req:FastifyRequest)=>safety.actor(bearerToken(req.headers.authorization)??req.cookies.avalon_session);
  // A fresh WeChat client has no Bearer session or browser Origin. The marker
  // selects the transport only; recovery must prove ownership without cookies.
  const nativeRecovery=(req:FastifyRequest)=>req.method==='POST' && req.url==='/api/sessions/switch'
    && req.headers.origin===undefined && req.headers.authorization===undefined
    && req.headers['x-avalon-client']==='minigame'
    && req.headers['content-type']?.split(';')[0].trim().toLowerCase()==='application/json';
  app.addHook('onRequest',async req=>{
    if(!storageHealthy||closing)throw new DomainError('SERVICE_UNAVAILABLE',503);
    if(process.env.CONTENT_SAFETY_MAINTENANCE==='true'&&!['/api/health'].includes(req.url)
      &&!req.url.startsWith('/api/content-safety/media/')&&!req.url.startsWith('/api/avatars/')&&!req.url.startsWith('/api/admin/'))
      throw new DomainError('SERVICE_UNAVAILABLE',503);
    // Only this callback uses WeChat message signatures instead of browser/session authentication.
    if(req.routeOptions.url==='/api/wechat/privacy' && (req.method==='GET'||req.method==='POST'))return;
    const websocketRequest=req.headers.upgrade==='websocket';
    const miniGameLogin=(req.method==='POST'&&req.url==='/api/sessions/minigame')||nativeRecovery(req);
    const socketTicket=websocketRequest&&req.url.startsWith('/api/rooms/')
      ? new URL(req.url,origin).searchParams.get('ticket')??undefined : undefined;
    if(!requestOriginAllowed({method:req.method,origin:req.headers.origin,authorization:req.headers.authorization,
      socketTicket,websocket:websocketRequest,miniGameLogin},origin))throw new DomainError('ORIGIN_REJECTED',403);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const isAvalonRequest = req.headers['x-avalon-request'] === '1';
      const isAdminRequest = req.url.startsWith('/api/admin') || Boolean(req.headers['x-admin-key']);
      if (!isAvalonRequest && !isAdminRequest && !bearerToken(req.headers.authorization) && !miniGameLogin)
        throw new DomainError('CSRF_REJECTED', 403);
    }
    // These entry routes do not normally need an existing session. When a
    // pending session is supplied, they must not sidestep the change screen.
    if (['/api/sessions/guest','/api/sessions/minigame','/api/sessions/web-handoff/exchange'].includes(req.url)) {
      const token=bearerToken(req.headers.authorization)??req.cookies.avalon_session;
      if(token)try { await store.authenticate(token); }
      catch(error) { if(!(error instanceof DomainError)||error.code!=='UNAUTHENTICATED')throw error; }
    }
  });
  app.addHook('onSend',async(_req,reply)=>{reply.header('Cache-Control','no-store');reply.header('X-Content-Type-Options','nosniff');});
  app.addHook('preSerialization',async(req,_reply,payload)=>{
    if(req.url.startsWith('/api/admin/'))return payload;
    const filtered=safety.sanitize(payload);
    // Only the authenticated owner sees original drafts. Do not seed profile editing
    // with a legacy moderation placeholder that could overwrite their saved data.
    if((req.url==='/api/me'||req.url==='/api/me/passphrase'||req.url.startsWith('/api/sessions/'))&&payload&&typeof payload==='object'&&'user' in payload)
      return {...filtered as object,user:(payload as {user:unknown}).user};
    return filtered;
  });
  app.setErrorHandler((err,_req,reply)=>{
    if(err instanceof DomainError)return reply.code(err.status).send({error:err.code});
    if(err instanceof z.ZodError)return reply.code(400).send({error:'INVALID_INPUT'});
    const status=(err as {statusCode?:number}).statusCode??500;
    return reply.code(status).send({error:status===429?'RATE_LIMITED':status<500?'INVALID_REQUEST':'INTERNAL_ERROR'});
  });
  registerWechatPrivacy(app,event=>privacy.receive(event));
  app.post('/api/me/privacy',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(req,reply)=>{
    const user=await authenticate(req),input=selfPrivacy.parse(req.body);
    if (user.id!==input.expectedUserId) throw new DomainError('SESSION_IDENTITY_CHANGED',409);
    const bearer=bearerToken(req.headers.authorization);
    const key=user.playerCode??user.id;
    loginAttempts.begin(key,req.ip);
    try {
      const proof=input.code&&!user.hasPassphrase ? await exchangeWechatCode(input.code,{
        appId:process.env.WECHAT_MINIGAME_APP_ID??'',appSecret:process.env.WECHAT_MINIGAME_APP_SECRET??'',
      }) : undefined;
      await privacy.self(user.id,(bearer??req.cookies.avalon_session)!,input,proof?.openid);
    } catch(error) {
      if(error instanceof DomainError && ['INVALID_CREDENTIALS','WECHAT_CODE_INVALID'].includes(error.code))
        loginAttempts.failure(key,req.ip);
      throw error;
    }
    loginAttempts.success(key,req.ip);
    if(!bearer)reply.clearCookie('avalon_session',{path:'/'});
    return {ok:true};
  });
  app.get('/api/health',async()=>{await store.health();return {status:'ok',storage:'postgresql',stage:6,roomSwitch:'atomic-v1',contentSafetyEnabled:safety.enabled};});
  app.get<{Params:{token:string}}>('/api/content-safety/media/:token',async(req,reply)=>{
    const media=await safety.media(req.params.token);if(!media)return reply.code(404).send({error:'NOT_FOUND'});
    return reply.type(media.mime).send(media.data);
  });
  app.get<{Params:{id:string}}>('/api/avatars/:id',async(req,reply)=>{
    const media=await safety.image(req.params.id);if(!media)return reply.code(404).send({error:'NOT_FOUND'});
    return reply.type(media.mime).send(media.data);
  });
  app.post('/api/sessions/guest',{config:{rateLimit:{max:15,timeWindow:'1 minute'}}},async(req,reply)=>{
    const {nickname, forceNew,registrationId,roomKey}=z.object({nickname:nicknameSchema, forceNew:z.boolean().optional(),
      registrationId:z.string().uuid().optional(),roomKey:z.string().trim().min(1).max(200).optional()}).strict().parse(req.body);
    if (!forceNew) {
      try{return {user:await authenticate(req,reply),newlyCreated:false};}catch(err){if(!(err instanceof DomainError)||err.code!=='UNAUTHENTICATED')throw err;}
    }
    await safety.text(nickname,'profile');
    const {user,token,recoveryCode,newlyCreated}=await store.createGuest(nickname,{registrationId,roomKey}); setSession(reply,token);
    return {user,newlyCreated,...(recoveryCode?{recoveryCode}:{})};
  });
  app.post('/api/sessions/refresh',async(req,reply)=>({user:await authenticate(req,reply,true)}));
  app.post('/api/sessions/switch', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const miniGameToken = bearerToken(req.headers.authorization);
    if(miniGameToken)await authenticate(req,reply);
    const { playerCode, expectedUserId, recoveryCode, passphrase } = z.object({
      playerCode: specialCodeSchema, recoveryCode: z.string().min(1).max(128).optional(), passphrase:z.string().min(1).max(128).optional(), expectedUserId: z.string().uuid().optional(),
    }).strict().refine(v=>!(v.recoveryCode&&v.passphrase)).parse(req.body);
    const recovering=nativeRecovery(req);
    if(recovering&&!passphrase&&!recoveryCode)throw new DomainError('ACCOUNT_RECOVERY_REQUIRED',403);
    const sourceToken=recovering?undefined:miniGameToken??req.cookies.avalon_session;
    let trustedSameAccount=false;
    if(sourceToken) {
      try { const source=await store.authenticate(sourceToken); trustedSameAccount=source.playerCode===playerCode; }
      catch(error) { if(!(error instanceof DomainError)||error.code!=='UNAUTHENTICATED')throw error; }
    }
    if(!trustedSameAccount)loginAttempts.begin(playerCode,req.ip);
    let result:Awaited<ReturnType<typeof store.switchAccount>>;
    try { result=await store.switchAccount(playerCode, expectedUserId, sourceToken, recoveryCode,passphrase); }
    catch(error) { if(!trustedSameAccount&&error instanceof DomainError&&['PASSPHRASE_INVALID','ACCOUNT_RECOVERY_INVALID','ACCOUNT_RECOVERY_REQUIRED','USER_NOT_FOUND'].includes(error.code))loginAttempts.failure(playerCode,req.ip); throw error; }
    const {user,token}=result;
    loginAttempts.success(playerCode,req.ip);
    if(!recovering)setSession(reply,token);
    return miniGameToken || req.headers['x-avalon-client'] === 'minigame' ? { user, token } : { user };
  });
  app.post('/api/sessions/minigame', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async req => {
    const appId = process.env.WECHAT_MINIGAME_APP_ID;
    const appSecret = process.env.WECHAT_MINIGAME_APP_SECRET;
    if (!appId || !appSecret) throw new DomainError('WECHAT_UNAVAILABLE', 503);
    return loginWithWechatCode(req.body, { appId, appSecret }, async (identity, registrationApproved) => {
      if(identity.nickname)await safety.text(identity.nickname,'profile',{openid:identity.openid});
      return store.loginWechat(identity, registrationApproved);
    });
  });
  app.post('/api/sessions/web-handoff', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async(req,reply)=>{
    const token=bearerToken(req.headers.authorization);
    if(!token)throw new DomainError('UNAUTHENTICATED',401);
    const user=await authenticate(req,reply);
    const {roomId}=z.object({roomId:z.string().uuid().optional()}).strict().parse(req.body);
    if(roomId)await store.roomFor(user.id,roomId);
    return webHandoffs.issue(token,user.id,roomId);
  });
  app.post('/api/sessions/web-handoff/exchange', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async(req,reply)=>{
    const {ticket}=z.object({ticket:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().parse(req.body);
    const handoff=webHandoffs.consume(ticket);
    const {user,token}=await store.createWebHandoffSession(handoff.sessionToken,handoff.userId,handoff.roomId);
    setSession(reply,token);
    return {user,...(handoff.roomId?{roomId:handoff.roomId}:{})};
  });
  app.post('/api/minigame/socket-ticket',async(req,reply)=>{
    const token=bearerToken(req.headers.authorization);
    if(!token)throw new DomainError('UNAUTHENTICATED',401);
    const user=await authenticate(req,reply);
    const {roomId}=z.object({roomId:z.string().uuid()}).strict().parse(req.body);
    await store.roomFor(user.id,roomId);
    return {ticket:miniGameTickets.issue(roomId,token)};
  });
  app.delete('/api/sessions',async(req,reply)=>{
    // A stale page must not revoke the account selected in another tab.
    if(req.headers['x-avalon-user']!==undefined)await authenticate(req,undefined,true);
    const token=bearerToken(req.headers.authorization)??req.cookies.avalon_session;
    if(token)await store.revokeSession(token);
    reply.clearCookie('avalon_session', { path: '/' });
    return { ok: true };
  });
  app.get('/api/me',async(req,reply)=>{const user=await authenticate(req,reply,true);return {user,roomId:user.mustChangePassphrase?null:await store.currentRoom(user.id)};});
  app.post('/api/me/passphrase',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(req,reply)=>{
    const current=await authenticate(req,reply,true);
    const {expectedUserId,passphrase}=z.object({expectedUserId:z.string().uuid(),passphrase:z.string()}).strict().parse(req.body);
    if(current.id!==expectedUserId)throw new DomainError('SESSION_IDENTITY_CHANGED',409);
    const token=bearerToken(req.headers.authorization)??req.cookies.avalon_session!;
    const user=await store.setPassphrase(current.id,token,passphrase);
    loginAttempts.clearAccount(user.playerCode!);
    const old=connections.get(current.id);
    if(old&&old.token!==token){send(old.socket,{type:'error',error:'UNAUTHENTICATED'});old.socket.close(4003,'Session expired');}
    return {user};
  });
  app.post('/api/me/recovery',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(req,reply)=>{
    const current=await authenticate(req,reply);
    const {expectedUserId}=z.object({expectedUserId:z.string().uuid()}).strict().parse(req.body);
    if(current.id!==expectedUserId)throw new DomainError('SESSION_IDENTITY_CHANGED',409);
    const token=bearerToken(req.headers.authorization)??req.cookies.avalon_session!;
    const result=await store.replaceRecoveryCode(current.id,token);
    const old=connections.get(current.id);
    if(old&&old.token!==token){send(old.socket,{type:'error',error:'UNAUTHENTICATED'});old.socket.close(4003,'Session expired');}
    return result;
  });
  app.patch('/api/me',async(req,reply)=>privateWrite(req,reply,async current=>{
    const input=profileSchema.parse(req.body),actor=await safetyActor(req);
    // Keep the per-player write lock until every in-flight moderation task has settled.
    const checks=[safety.text(input.nickname,'profile',actor),safety.avatar(input.avatarUrl,actor),safety.avatar(input.wechatAvatarUrl,actor,false,'wechat')] as const;
    await Promise.allSettled(checks);
    const [,avatarUrl,wechatAvatarUrl]=await Promise.all(checks);
    const user=await accounts.updateProfile(current.id,{...input,...(avatarUrl!==undefined?{avatarUrl}:{}),...(wechatAvatarUrl!==undefined?{wechatAvatarUrl}:{})});
    const roomId=await store.currentRoom(user.id);if(roomId)publish(roomId);return {user};
  }));
  app.get('/api/me/stats',async(req,reply)=>accounts.statistics((await authenticate(req,reply)).id));
  app.get('/api/me/games',async(req,reply)=>accounts.history((await authenticate(req,reply)).id,historyQuery.parse(req.query)));
  app.get<{Params:{id:string}}>('/api/games/:id/replay',async(req,reply)=>accounts.replay((await authenticate(req,reply)).id,z.string().uuid().parse(req.params.id)));
  app.put<{Params:{id:string}}>('/api/me/favorites/:id',async(req,reply)=>accounts.favorite((await authenticate(req,reply)).id,z.string().uuid().parse(req.params.id),true));
  app.delete<{Params:{id:string}}>('/api/me/favorites/:id',async(req,reply)=>accounts.favorite((await authenticate(req,reply)).id,z.string().uuid().parse(req.params.id),false));
  app.get('/api/me/presets',async(req,reply)=>({presets:await accounts.presets((await authenticate(req,reply)).id)}));
  app.post('/api/me/presets',async(req,reply)=>privateWrite(req,reply,async user=>{
    const input=presetSchema.parse(req.body);
    await safety.text(input.name,'profile',await safetyActor(req));
    return {preset:await accounts.savePreset(user.id,input)};
  }));
  app.delete<{Params:{id:string}}>('/api/me/presets/:id',async(req,reply)=>accounts.deletePreset((await authenticate(req,reply)).id,z.string().uuid().parse(req.params.id)));
  app.get('/api/me/dedicated-rooms',async(req,reply)=>({rooms:await special.rooms((await authenticate(req,reply)).id)}));
  const roomAccess = z.object({settings:settingsSchema.optional(),dedicatedRoomId:z.string().uuid().optional(),password:roomPasswordSchema.optional()}).strict();
  const createRoomBody = z.union([settingsSchema,roomAccess]).optional();
  app.post('/api/rooms',async(req,reply)=>{
    const user=await authenticate(req,reply),parsed=createRoomBody.parse(req.body);
    const access=parsed && !('playerCount' in parsed)?parsed:{};
    const initialSettings=parsed && 'playerCount' in parsed?parsed:access.settings;
    return {room:await store.createRoom(user,initialSettings,access)};
  });
  app.post('/api/rooms/join',{config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async(req,reply)=>{
    const user=await authenticate(req,reply);
    // Accept existing longer passwords for joining; new or changed passwords use roomPasswordSchema (4–8).
    const {key,password,switchFrom}=z.object({
      key:z.string().trim().min(1).max(200),password:z.string().max(64).optional(),
      switchFrom:z.object({id:z.string().uuid(),confirmed:z.boolean()}).strict().optional(),
    }).strict().parse(req.body);
    const {room,leftRoomId}=await store.joinOrSwitch(user,key,password,switchFrom);
    if (leftRoomId) publish(leftRoomId);
    publish(room.id);
    return {room};
  });
  app.post<{Params:{id:string}}>('/api/rooms/:id/password',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(req,reply)=>{
    const user=await authenticate(req,reply),id=z.string().uuid().parse(req.params.id);
    const {password,expectedVersion}=z.object({password:roomPasswordSchema,expectedVersion:z.number().int().positive()}).strict().parse(req.body);
    const room=await store.updateRoomPassword(user.id,id,password,expectedVersion);publish(id);return {room};
  });
  app.get<{Params:{id:string}}>('/api/rooms/:id',async(req,reply)=>store.roomFor((await authenticate(req,reply)).id,z.string().uuid().parse(req.params.id)));

  const voiceRateKey=(req:FastifyRequest)=>{
    const token=bearerToken(req.headers.authorization);
    return token?'voice:'+createHash('sha256').update(token).digest('hex'):req.ip;
  };
  app.post<{Params:{id:string}}>('/api/rooms/:id/wechat-voice-members',{
    config:{rateLimit:{max:60,timeWindow:'1 minute',keyGenerator:voiceRateKey}},
  },async(req,reply)=>{
    const token=bearerToken(req.headers.authorization);
    if(!token)throw new DomainError('UNAUTHENTICATED',401);
    const user=await authenticate(req,reply);
    if(!wechatVoiceEnabled)throw new DomainError('WECHAT_VOICE_DISABLED',503);
    const id=z.string().uuid().parse(req.params.id);
    const input=z.object({
      nonceStr:z.string().regex(/^[0-9a-f]{48}$/),
      openIdList:z.array(z.string().min(1).max(128)).max(10),
      leave:z.boolean().optional(),
    }).strict().parse(req.body);
    const {room}=await store.roomFor(user.id,id);
    if(room.settings.playerCount>10)throw new DomainError('WECHAT_VOICE_LIMIT',409);
    return {playerIds:voicePresence.resolve(user.id,id,token,room.members,input)};
  });

  app.post<{Params:{id:string}}>('/api/rooms/:id/wechat-voice-ticket',{config:{rateLimit:{max:10,timeWindow:'1 minute',keyGenerator:voiceRateKey}}},async(req,reply)=>{
    const user=await authenticate(req,reply);
    const token=bearerToken(req.headers.authorization);
    if(!token) throw new DomainError('UNAUTHENTICATED',401);
    if(!wechatVoiceEnabled)throw new DomainError('WECHAT_VOICE_DISABLED',503);
    const id=z.string().uuid().parse(req.params.id);
    const {code}=z.object({code:z.string().trim().min(1).max(512)}).strict().parse(req.body);
    reply.header('Cache-Control','no-store');
    return issueWechatVoiceTicket(user.id,id,code,{
      appId:process.env.WECHAT_MINIGAME_APP_ID??'',appSecret:process.env.WECHAT_MINIGAME_APP_SECRET??'',
    },async(userId,roomId)=>{
      const {room}=await store.roomFor(userId,roomId);
      const row=(await store.pool.query<{wechat_openid:string|null}>('SELECT wechat_openid FROM users WHERE id=$1',[userId])).rows[0];
      return {openid:row?.wechat_openid,playerCount:room.settings.playerCount};
    },fetch,(openid,nonceStr)=>voicePresence.issue(user.id,id,token,openid,nonceStr));
  });

  app.get<{Params:{id:string}}>('/api/rooms/:id/voice-token',async(req,reply)=>{
    const user=await authenticate(req,reply);
    const roomId=z.string().uuid().parse(req.params.id);
    const { room } = await store.roomFor(user.id,roomId);
    if (!room.settings.voiceChatEnabled) {
      reply.status(403);
      return { error: 'VOICE_DISABLED', message: '本房间为常规聚会房，未开启语音功能。' };
    }
    const rtcUid=uuidToRtcUid(user.id);
    const channelName=`avalon-${roomId}`;
    return generateVoiceToken(channelName,rtcUid);
  });

  app.get('/api/friends',async(req,reply)=>{
    const user=await authenticate(req,reply);
    return {friends:await friendsService.listFriends(user.id)};
  });

  app.post('/api/friends/request',{config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async(req,reply)=>{
    const user=await authenticate(req,reply);
    const {query}=z.object({query:z.string().trim().min(1).max(50)}).strict().parse(req.body);
    return friendsService.sendRequest(user.id,query);
  });

  app.post<{Params:{id:string}}>('/api/friends/:id/accept',async(req,reply)=>{
    const user=await authenticate(req,reply);
    const requesterId=z.string().uuid().parse(req.params.id);
    return friendsService.respondRequest(user.id,requesterId,true);
  });

  app.delete<{Params:{id:string}}>('/api/friends/:id',async(req,reply)=>{
    const user=await authenticate(req,reply);
    const targetId=z.string().uuid().parse(req.params.id);
    return friendsService.removeFriend(user.id,targetId);
  });

  app.get<{Params:{id:string}}>('/api/friends/:id/chat',async(req,reply)=>{
    const user=await authenticate(req,reply);
    const friendId=z.string().uuid().parse(req.params.id);
    const client=await store.pool.connect();
    try{
      const res=await client.query<any>(`
        SELECT id, sender_id, receiver_id, message, created_at
        FROM direct_messages
        WHERE (sender_id=$1 AND receiver_id=$2) OR (sender_id=$2 AND receiver_id=$1)
        ORDER BY created_at DESC
        LIMIT 50
      `,[user.id,friendId]);
      const list=res.rows.reverse().map((r: any)=>({
        id:r.id,
        senderId:r.sender_id,
        receiverId:r.receiver_id,
        message:r.message,
        createdAt:new Date(r.created_at).toISOString(),
        isSelf:r.sender_id===user.id,
      }));
      return {messages:list};
    }finally{client.release();}
  });

  app.post<{Params:{id:string}}>('/api/friends/:id/chat',async(req,reply)=>privateWrite(req,reply,async user=>{
    const friendId=z.string().uuid().parse(req.params.id);
    const {text}=z.object({text:z.string().trim().min(1).max(500)}).strict().parse(req.body);
    await safety.text(text,'chat',await safetyActor(req));
    const client=await store.pool.connect();
    const msgId=randomUUID();
    const timestamp=new Date().toISOString();
    try{
      await client.query(`
        INSERT INTO direct_messages(id, sender_id, receiver_id, message, created_at)
        VALUES($1,$2,$3,$4,now())
      `,[msgId,user.id,friendId,text]);
    }finally{client.release();}

    // If target friend has an active WebSocket, push directChat in real time
    const targetConn=connections.get(friendId);
    if(targetConn&&targetConn.socket.readyState===1){
      send(targetConn.socket,{
        type:'directChat',
        messageId:msgId,
        fromUser:user,
        text,
        timestamp,
      });
    }
    return {ok:true,messageId:msgId,timestamp};
  }));

  app.post<{Params:{id:string}}>('/api/rooms/:id/chat',async(req,reply)=>privateWrite(req,reply,async user=>{
    const roomId=z.string().uuid().parse(req.params.id);
    const {room}=await store.roomFor(user.id,roomId);
    const {text}=z.object({text:z.string().trim().min(1).max(200)}).strict().parse(req.body);
    await safety.text(text,'chat',await safetyActor(req));
    const member=room.members.find(m=>m.id===user.id);
    const seat=member?.seat??0;
    const messageId=randomUUID();
    const timestamp=new Date().toISOString();
    for(const c of connections.values()){
      if(c.roomId===roomId){
        send(c.socket,{
          type:'roomChat',
          messageId,
          fromUserId:user.id,
          seat,
          nickname:user.nickname,
          text,
          timestamp,
        });
      }
    }
    return {ok:true,messageId};
  }));

  app.post<{Params:{id:string}}>('/api/rooms/:id/invite',async(req,reply)=>{
    const user=await authenticate(req,reply);
    const roomId=z.string().uuid().parse(req.params.id);
    const {room}=await store.roomFor(user.id,roomId);
    const {targetUserId}=z.object({targetUserId:z.string().uuid()}).strict().parse(req.body);
    const targetConn=connections.get(targetUserId);
    if(targetConn&&targetConn.socket.readyState===1){
      send(targetConn.socket,{
        type:'roomInvitation',
        fromUser:user,
        roomId:room.id,
        roomCode:room.code,
      });
      return {sent:true,online:true};
    }
    return {sent:true,online:false};
  });

  // --- Admin & Growth System (Scheme 2) ---
  const requireAdmin = (req: FastifyRequest, reply: FastifyReply) => {
    const key = (req.headers['x-admin-key'] as string) || (req.query as any)?.admin_key;
    if (!adminService.verifyKey(key)) {
      reply.code(401);
      throw new DomainError('UNAUTHORIZED_ADMIN', 401);
    }
  };

  // Do not accept secrets in the query string for privacy administration.
  const privacyAdmin=(req:FastifyRequest)=>{
    const key=req.headers['x-admin-key'];
    if(typeof key!=='string'||!adminService.verifyKey(key))throw new DomainError('UNAUTHORIZED_ADMIN',401);
  };
  app.get('/api/admin/privacy/requests',async req=>{
    privacyAdmin(req);return {requests:await privacy.openRequests()};
  });
  app.post('/api/admin/privacy/requests',async req=>{
    privacyAdmin(req);await privacy.verifiedRequest(adminPrivacy.parse(req.body));return {ok:true};
  });
  app.post<{Params:{id:string}}>('/api/admin/privacy/requests/:id/resolve',async req=>{
    privacyAdmin(req);
    await privacy.review(z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.id),reviewPrivacy.parse(req.body));
    return {ok:true};
  });

  app.post('/api/admin/verify', async (req, reply) => {
    const { key } = z.object({ key: z.string() }).parse(req.body);
    if (!adminService.verifyKey(key)) {
      reply.code(401);
      return { ok: false };
    }
    return { ok: true };
  });

  const analytics=new AnalyticsReader(store.pool,store.now);
  app.get('/api/admin/analytics',{config:{rateLimit:{max:30,timeWindow:'1 minute'}}},async req=>{
    privacyAdmin(req);
    return analytics.report(req.query);
  });

  app.get('/api/admin/overview', async (req, reply) => {
    requireAdmin(req, reply);
    return adminService.getOverview(connections.size);
  });
  const timeOrder=z.object({dir:z.enum(['desc','asc']).optional()});
  app.get('/api/admin/content-safety/reviews',async(req,reply)=>{requireAdmin(req,reply);const {dir}=timeOrder.parse(req.query);return {reviews:await safety.reviews(dir)};});
  app.post('/api/admin/content-safety/reload',async(req,reply)=>{requireAdmin(req,reply);await safety.initialize();return {ok:true};});
  app.post<{Params:{id:string}}>('/api/admin/content-safety/reviews/:id',async(req,reply)=>{
    requireAdmin(req,reply);const input=z.object({decision:z.enum(['pass','risky']),note:z.string().trim().min(1).max(200)}).strict().parse(req.body);
    return safety.resolveReview(z.string().uuid().parse(req.params.id),input.decision,input.note);
  });

  app.get('/api/admin/settings', async (req, reply) => {
    requireAdmin(req, reply);
    return adminService.getSystemSettings();
  });

  app.post('/api/admin/settings', async (req, reply) => {
    requireAdmin(req, reply);
    const { key } = z.object({ key: z.string() }).parse(req.body);
    let { value } = z.object({ value: z.any() }).parse(req.body);
    if(key==='broadcast_announcement') {
      value=z.object({text:z.string().max(500),enabled:z.boolean()}).strict().parse(value);
      if(value.text.trim())await safety.text(value.text,'chat');
    }
    await adminService.updateSystemSetting(key, value);
    if (key === 'broadcast_announcement' && value && typeof value === 'object') {
      for (const c of connections.values()) {
        send(c.socket, { type: 'systemAnnouncement', text: value.text || '', enabled: Boolean(value.enabled) });
      }
    }
    return { ok: true };
  });

  app.get('/api/admin/dedicated-rooms',async(req,reply)=>{
    requireAdmin(req,reply);
    return {rooms:await special.rooms(),pendingCodes:await special.pendingRoomCodes()};
  });
  app.post<{Params:{id:string}}>('/api/admin/dedicated-rooms/:id/reclaim',async(req,reply)=>{
    requireAdmin(req,reply);
    const {code,managerId}=z.object({code:specialCodeSchema,managerId:z.string().uuid()}).strict().parse(req.body);
    await special.reclaimRoom(z.string().uuid().parse(req.params.id),code,managerId);
    return {ok:true};
  });
  app.post('/api/admin/dedicated-rooms',async(req,reply)=>{requireAdmin(req,reply);const input=dedicatedRoomSchema.parse(req.body);await safety.text(input.name,'profile');await special.saveRoom(input);return {ok:true};});
  app.put<{Params:{id:string}}>('/api/admin/dedicated-rooms/:id',async(req,reply)=>{requireAdmin(req,reply);const input=dedicatedRoomSchema.parse(req.body);await safety.text(input.name,'profile');await special.saveRoom(input,z.string().uuid().parse(req.params.id));return {ok:true};});
  app.get('/api/admin/player-codes',async(req,reply)=>{requireAdmin(req,reply);return {codes:await special.reservations()};});
  app.get('/api/admin/player-codes/history',async(req,reply)=>{
    requireAdmin(req,reply);const {cursor,limit,dir}=timeOrder.extend({cursor:z.string().min(1).max(512).optional(),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict().parse(req.query);
    return special.allocationHistory(cursor,limit,dir);
  });
  app.get('/api/admin/player-codes/check',async(req,reply)=>{
    requireAdmin(req,reply);const {code,userId}=z.object({code:specialCodeSchema,userId:z.string().uuid().optional()}).parse(req.query);
    return special.availability(code,userId);
  });
  app.post('/api/admin/player-codes',async(req,reply)=>{requireAdmin(req,reply);const {code,note}=z.object({code:specialCodeSchema,note:z.string().trim().max(80).default('')}).strict().parse(req.body);await special.reserveCode(code,note);return {ok:true};});
  app.delete<{Params:{code:string}}>('/api/admin/player-codes/:code',async(req,reply)=>{requireAdmin(req,reply);await special.releaseReservation(specialCodeSchema.parse(req.params.code));return {ok:true};});
  async function notifyCodeChanged(id:string,playerCode:string) {
    const conn=connections.get(id);if(conn)send(conn.socket,{type:'playerCodeChanged',playerCode});
    const roomId=await store.currentRoom(id);if(roomId)publish(roomId);
  }
  app.post<{Params:{code:string}}>('/api/admin/player-codes/:code/reclaim',async(req,reply)=>{
    requireAdmin(req,reply);
    const {userId,assignmentId,state}=z.object({userId:z.string().uuid(),assignmentId:z.string().uuid(),
      state:z.enum(['assigned','retired'])}).strict().parse(req.body);
    const result=await special.reclaimCode(userId,specialCodeSchema.parse(req.params.code),assignmentId,state);
    if(result.newCode)await notifyCodeChanged(userId,result.newCode);
    return result;
  });
  app.post<{Params:{id:string}}>('/api/admin/users/:id/player-code',async(req,reply)=>{
    requireAdmin(req,reply);const id=z.string().uuid().parse(req.params.id);
    const {playerCode,expectedCode}=z.object({playerCode:specialCodeSchema,expectedCode:specialCodeSchema}).strict().parse(req.body);
    const result=await special.assignCode(id,playerCode,expectedCode);
    await notifyCodeChanged(id,playerCode);
    return result;
  });
  app.get<{Params:{id:string}}>('/api/admin/users/:id/player-code-history',async(req,reply)=>{requireAdmin(req,reply);return {history:await special.audit(z.string().uuid().parse(req.params.id))};});
  const listQuery=z.object({
    limit:z.coerce.number().int().min(1).max(100).optional(),
    offset:z.coerce.number().int().min(0).max(2147483647).default(0),
    sort:z.string().max(24).optional(),dir:z.enum(['asc','desc']).optional(),
  });
  function orderFor(list:keyof typeof listFields, {sort,dir}:z.infer<typeof listQuery>): Order|undefined {
    if(sort===undefined && dir===undefined)return;
    if(!sort || !dir || !(listFields[list] as readonly string[]).includes(sort))throw new DomainError('INVALID_INPUT',400);
    return {sort,dir};
  }
  app.get('/api/admin/users', async (req, reply) => {
    requireAdmin(req, reply);
    const page=listQuery.extend({query:z.string().optional(),min:z.coerce.number().refine(n=>samples.some(v=>v===n)).default(0)}).parse(req.query);
    return adminService.searchUsers(page.query,page.limit??50,page.offset,orderFor('users',page),page.min);
  });

  app.post<{Params:{id:string}}>('/api/admin/users/:id/passphrase',{config:{rateLimit:{max:10,timeWindow:'1 minute'}}},async(req,reply)=>{
    requireAdmin(req,reply);
    const id=z.string().uuid().parse(req.params.id);
    const {expectedPlayerCode,temporaryPassphrase}=z.object({expectedPlayerCode:specialCodeSchema,temporaryPassphrase:z.string()}).strict().parse(req.body);
    const result=await store.setTemporaryPassphrase(id,expectedPlayerCode,temporaryPassphrase);
    loginAttempts.clearAccount(result.playerCode);
    const old=connections.get(id);
    if(old){send(old.socket,{type:'error',error:'UNAUTHENTICATED'});old.socket.close(4003,'Session expired');}
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/admin/users/:id/ban', async (req, reply) => {
    requireAdmin(req, reply);
    const userId = z.string().uuid().parse(req.params.id);
    const { isBanned, reason } = z.object({ isBanned: z.boolean(), reason: z.string().optional() }).parse(req.body);
    await adminService.banUser(userId, isBanned, reason);
    if (isBanned) {
      const conn = connections.get(userId);
      if (conn) {
        send(conn.socket, { type: 'error', error: 'USER_BANNED' });
        conn.socket.close(4003, 'User banned');
        connections.delete(userId);
      }
    }
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>('/api/admin/users/:id/vip', async (req, reply) => {
    requireAdmin(req, reply);
    const userId = z.string().uuid().parse(req.params.id);
    const { days } = z.object({ days: z.number().int().min(1).max(3650) }).parse(req.body);
    const vipUntil = await adminService.grantVip(userId, days);
    return { ok: true, vipUntil };
  });

  app.post<{ Params: { id: string } }>('/api/admin/users/:id/reset-profile', async (req, reply) => {
    requireAdmin(req, reply);
    const userId = z.string().uuid().parse(req.params.id);
    const { resetNickname, resetAvatar } = z.object({ resetNickname: z.boolean().optional(), resetAvatar: z.boolean().optional() }).parse(req.body);
    await adminService.resetUserProfile(userId, resetNickname, resetAvatar);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/admin/users/:id', async (req, reply) => {
    requireAdmin(req, reply);
    const userId = z.string().uuid().parse(req.params.id);
    await adminService.deleteUser(userId);
    const conn = connections.get(userId);
    if (conn) {
      send(conn.socket, { type: 'error', error: 'USER_NOT_FOUND' });
      conn.socket.close(4004, 'User deleted');
      connections.delete(userId);
    }
    return { ok: true };
  });

  app.post('/api/admin/users/batch-delete-empty/preview', async (req, reply) => {
    requireAdmin(req, reply);
    reply.header('Cache-Control', 'no-store');
    return adminService.previewEmptyUsers();
  });

  app.post('/api/admin/users/batch-delete-empty', async (req, reply) => {
    requireAdmin(req, reply);
    const confirmation = z.object({
      batchId: z.string().uuid(), excludedIds: z.array(z.string().uuid()), selectedCount: z.number().int().positive(),
      acceptedRiskIds: z.array(z.string().uuid()).default([]),
    }).strict().parse(req.body);
    const deleted = await adminService.deleteEmptyUsers(confirmation);
    for (const id of deleted) {
      const conn = connections.get(id);
      if (!conn) continue;
      send(conn.socket, { type: 'error', error: 'USER_NOT_FOUND' });
      conn.socket.close(4004, 'User deleted');
      connections.delete(id);
    }
    return { ok: true, deletedCount: deleted.length };
  });

  app.get<{ Params: { id: string } }>('/api/admin/users/:id/friends', async (req, reply) => {
    requireAdmin(req, reply);
    const userId = z.string().uuid().parse(req.params.id);
    return { friends: await adminService.getUserFriends(userId) };
  });

  const roomPageQuery = listQuery.extend({limit:z.coerce.number().int().min(1).max(100).default(20)});
  const roomListQuery = roomPageQuery.extend({filter:z.enum(['active','pending','playing']).default('active')});
  app.get('/api/admin/rooms', async (req, reply) => {
    requireAdmin(req, reply);
    const page=roomListQuery.parse(req.query);
    return adminService.getRooms(page.filter,page.limit,page.offset,orderFor('rooms',page));
  });

  app.post<{ Params: { id: string } }>('/api/admin/rooms/:id/kill', async (req, reply) => {
    requireAdmin(req, reply);
    const roomId = z.string().uuid().parse(req.params.id);
    await store.forceCloseRoom(roomId);
    for (const [uid, c] of connections.entries()) {
      if (c.roomId === roomId) {
        send(c.socket, { type: 'roomClosed' });
        c.socket.close(1000, 'Room closed by admin');
        connections.delete(uid);
      }
    }
    publish(roomId);
    return { ok: true };
  });

  app.get('/api/admin/games', async (req, reply) => {
    requireAdmin(req, reply);
    const page=roomPageQuery.parse(req.query), {limit,offset}=page;
    const games=await adminService.getGameHistory(limit+1,offset,orderFor('games',page));
    return {games:games.slice(0,limit),hasMore:games.length>limit};
  });

  app.get<{ Params: { id: string } }>('/api/admin/games/:id/replay', async (req, reply) => {
    requireAdmin(req, reply);
    const id = z.string().uuid().parse(req.params.id);
    return await adminService.getGameReplay(id);
  });

  app.get('/api/admin/redemption-codes', async (req, reply) => {
    requireAdmin(req, reply);
    const page=listQuery.parse(req.query),limit=page.limit??50;
    const codes=await adminService.listRedemptionCodes(limit+1,page.offset,orderFor('codes',page));
    return {codes:codes.slice(0,limit),hasMore:codes.length>limit};
  });

  app.post('/api/admin/redemption-codes/generate', async (req, reply) => {
    requireAdmin(req, reply);
    const { count, days, note } = z.object({
      count: z.number().int().min(1).max(100),
      days: z.number().int().min(1).max(365),
      note: z.string().optional(),
    }).parse(req.body);
    const codes = await adminService.generateRedemptionCodes(count, days, note);
    return { codes };
  });

  app.post('/api/admin/broadcast', async (req, reply) => {
    requireAdmin(req, reply);
    const { text, enabled } = z.object({ text: z.string().max(500), enabled: z.boolean() }).parse(req.body);
    if(text.trim())await safety.text(text,'chat');
    await adminService.updateSystemSetting('broadcast_announcement', { text, enabled });
    for (const c of connections.values()) {
      send(c.socket, { type: 'systemAnnouncement', text, enabled });
    }
    return { ok: true };
  });

  // Public system status & user redemption
  app.get('/api/system/announcement', async () => {
    const settings = await adminService.getSystemSettings();
    return {
      announcement: settings.announcement,
      freeAccessMode: settings.freeAccessMode,
    };
  });

  app.post('/api/me/redeem', async (req, reply) => {
    const user = await authenticate(req, reply);
    const { code } = z.object({ code: z.string().trim().min(4).max(16) }).parse(req.body);
    return adminService.redeemCode(user.id, code);
  });

  const wsUsers=new WeakMap<FastifyRequest,{user:User;token:string}>();
  app.get<{Params:{id:string}}>('/api/rooms/:id/socket',{
    websocket:true,preValidation:async req=>{
      const roomId=z.string().uuid().parse(req.params.id);
      const ticket=(req.query as {ticket?:string}).ticket;
      const token=ticket?miniGameTickets.consume(ticket,roomId):req.cookies.avalon_session;
      const user=await store.authenticate(token);
      const expectedUserId=z.string().uuid().optional().parse((req.query as {expectedUserId?:string}).expectedUserId);
      if(expectedUserId&&expectedUserId!==user.id)throw new DomainError('ACCOUNT_IDENTITY_CHANGED',409);
      await store.roomFor(user.id,roomId);
      wsUsers.set(req,{user,token:token!});
    },
  },(socket,req)=>{
    const {user,token}=wsUsers.get(req)!;
    const c:Connection={socket,roomId:req.params.id,id:randomUUID(),alive:true,token,userId:user.id};
    let count=0,windowStart=Date.now();
    const ready=serial(`user:${user.id}`,async()=>{
      if(closing||!storageHealthy||socket.readyState!==1)return;
      await store.connect(user.id,c.roomId,c.id);
      const old=connections.get(user.id); connections.set(user.id,c);
      if(old){send(old.socket,{type:'takenOver'});old.socket.close(4001,'Taken over');}
      publish(c.roomId);
    });
    void ready.catch(err=>{send(socket,{type:'error',error:err instanceof DomainError?err.code:'SERVICE_UNAVAILABLE'});socket.close(1013,'Connection failed');});
    socket.on('pong',()=>{c.alive=true;});
    // Attach synchronously, then queue behind authentication/presence persistence.
    socket.on('message',raw=>{
      if(Date.now()-windowStart>10000){count=0;windowStart=Date.now();}
      if(++count>50){socket.close(4008,'Rate limit');return;}
      void serial(`user:${user.id}`,async()=>{
        await ready;
        if(closing||!storageHealthy||connections.get(user.id)!==c)return;
        let commandId='';
        try{
          await store.authenticate(c.token);
          if(closing||!storageHealthy||connections.get(user.id)!==c)return;
          const message=JSON.parse(raw.toString());
          if(message.type==='sync'){
            const {room}=await store.roomFor(user.id,c.roomId);
            send(socket,{type:'snapshot',room});return;
          }
          const command=commandSchema.parse(message);commandId=command.commandId;
          const result=await store.execute(user.id,c.roomId,command,c.id);
          if(result.dealEndsAt)scheduleDeal(c.roomId,result.dealEndsAt);
          send(socket,result.result);
          if(result.left){connections.delete(user.id);send(socket,{type:'left'});socket.close(1000,'Left');}
          if(result.kickedUserId){
            const kicked=connections.get(result.kickedUserId);
            if(kicked&&kicked.roomId===c.roomId){connections.delete(result.kickedUserId);send(kicked.socket,{type:'left'});kicked.socket.close(1000,'Kicked');}
          }
          publish(c.roomId);
        }catch(err){
          const error=err instanceof DomainError?err.code:'INVALID_INPUT';
          send(socket,{type:'commandResult',commandId,ok:false,error});
          if(error==='UNAUTHENTICATED'||error==='PASSPHRASE_CHANGE_REQUIRED'){send(socket,{type:'error',error});socket.close(4003,'Session expired');}
          else if(error!=='SERVICE_UNAVAILABLE')publish(c.roomId);
        }
      }).catch(()=>{send(socket,{type:'error',error:'SERVICE_UNAVAILABLE'});});
    });
    socket.on('close',()=>{
      void serial(`user:${user.id}`,async()=>{
        await ready.catch(()=>{});
        if(connections.get(user.id)!==c)return;
        connections.delete(user.id);
        if(!storageHealthy)return;
        await store.disconnect(user.id,c.roomId,c.id);
        if(!closing)publish(c.roomId);
      }).catch(()=>{});
    });
    socket.on('error',()=>socket.close());
  });
  let ticking=false;
  const tick=async()=>{
    if(ticking||closing||!storageHealthy)return;
    ticking=true;
    try{
      voicePresence.expire();
      const ids:string[]=[];
      for(const c of connections.values()) {
        if(!c.alive){c.socket.terminate();continue;}
        try{await store.authenticate(c.token);}catch(err){
          if(err instanceof DomainError && ['UNAUTHENTICATED','PASSPHRASE_CHANGE_REQUIRED','USER_BANNED'].includes(err.code)){send(c.socket,{type:'error',error:err.code});c.socket.close(4003,'Session expired');continue;}throw err;
        }
        ids.push(c.id);c.alive=false;c.socket.ping();
      }
      if(closing||!storageHealthy)return;
      await store.touch(ids);
      if(closing||!storageHealthy)return;
      for(const roomId of await store.maintain())publish(roomId);
      // Do not interrupt unrelated live games when a deferred notification cannot be handled.
      if(!closing)await privacy.retryDeferred().catch(()=>console.warn('Deferred privacy request retry failed'));
    }catch{
      for(const c of connections.values()){send(c.socket,{type:'error',error:'SERVICE_UNAVAILABLE'});c.socket.close(1013,'Service unavailable');}
    }finally{ticking=false;}
  };
  const timer=setInterval(()=>{track(tick());},options.maintenanceMs??options.heartbeatMs??15000);timer.unref();
  app.addHook('preClose',async()=>{
    closing=true;clearInterval(timer);
    for(const pending of dealTimers.values())clearTimeout(pending);dealTimers.clear();
    const current=[...connections.values()];
    for(const c of current)c.socket.terminate();
    // Close event callbacks and queued writes must finish before releasing the database owner.
    await new Promise(resolve=>setImmediate(resolve));
    while(tasks.size)await Promise.allSettled([...tasks]);
    connections.clear();
    if(storageHealthy)await owner.query("SELECT pg_advisory_unlock(hashtext(current_schema() || ':server'))").catch(()=>{});
    owner.release(true);
  });
  return {app,store,ownershipLost};
}
