import type { MicMode } from '@avalon/contracts';
type Callbacks<T = void> = { success(value: T): void; fail?(error: unknown): void };
export type VoiceTicket = { groupId: string; nonceStr: string; timeStamp: number; signature: string };
type ResolveMembers = (roomId:string, input:{nonceStr:string;openIdList:string[];leave?:boolean})=>Promise<(string|null)[]>;
type VoiceMapping = { nonceStr:string; busy:boolean; timer?:ReturnType<typeof setTimeout>; rebindAfter?:number };
const TRANSIENT_VOICE_ERROR = /^(?:NETWORK(?:_[A-Z]+)?|RATE_LIMITED|HTTP_5\d\d)$/;
export interface NativeVoiceRuntime {
  requirePrivacyAuthorize?(options: Callbacks): void;
  authorize?(options: Callbacks & { scope: 'scope.record' }): void;
  joinVoIPChat?(options: Callbacks<{openIdList?:string[]}> & VoiceTicket & { roomType:'voice';muteConfig:{muteMicrophone:boolean;muteEarphone:boolean} }): void;
  exitVoIPChat?(options: Callbacks): void;
  updateVoIPChatMuteConfig?(options: Callbacks & {muteConfig:{muteMicrophone:boolean;muteEarphone:boolean}}): void;
  onVoIPChatMembersChanged?(callback:(event:{openIdList:string[]})=>void):void;
  onVoIPChatSpeakersChanged?(callback:(event:{openIdList:string[]})=>void):void;
  onVoIPChatInterrupted?(callback:()=>void):void;
}

function invoke<T>(call:(callbacks:Callbacks<T>)=>void, timeout=15000):Promise<T> {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('语音操作超时，请重试')),timeout);
    try { call({success:value=>{clearTimeout(timer);resolve(value);},fail:error=>{clearTimeout(timer);const e=error as {errMsg?:string;errCode?:number};const detail=String(e?.errMsg??'未返回详情，请检查麦克风权限和语音能力').slice(0,240);reject(Error('微信语音调用失败：'+detail+(e?.errCode!==undefined?'（错误码 '+e.errCode+'）':'')));}}); }
    catch { clearTimeout(timer);reject(Error('微信语音接口不可用，请使用已开通权限的手机微信')); }
  });
}

export class NativeVoice {
  get connecting(){return this.busy;}
  joined=false;
  microphoneMuted=true;
  speakerMuted=false;
  members=0;
  speakers=0;
  private notice='未加入微信语音';
  get message(){
    if(!this.joined||this.cleanupFailed)return this.notice;
    return this.microphoneMuted?'已加入微信语音 · 麦克风已关闭':'已加入微信语音 · 麦克风已开启';
  }
  private identities=new Map<string,string>();
  private memberIds:string[]=[];
  private speakerIds:string[]=[];
  private mapping?:VoiceMapping;
  get playerStates():Record<string,'live'|'speaking'>{
    if(!this.joined)return {};const speakers=new Set(this.speakerIds);
    return Object.fromEntries(this.memberIds.filter(id=>this.identities.has(id)).map(id=>[this.identities.get(id)!,speakers.has(id)?'speaking':'live']));
  }
  private async refreshIdentities(retry=true, canRebind=true){
    const call=this.mapping;
    if(!this.resolveMembers||!call||call.busy||!this.joined||!this.roomId)return;
    clearTimeout(call.timer);
    call.busy=true;
    const roomId=this.roomId;
    const openIdList=this.memberIds;
    let retrySoon=false;
    let retryDelay:number|undefined;
    let rebound=false;
    try{
      const ids=await this.resolveMembers(roomId,{nonceStr:call.nonceStr,openIdList});
      if(call!==this.mapping||openIdList!==this.memberIds)return;
      if(!Array.isArray(ids)||ids.length!==openIdList.length)return;
      this.identities.clear();
      ids.forEach((id,i)=>{if(typeof id==='string'&&id)this.identities.set(openIdList[i]!,id);});
      // A new peer may see us before we see them. Retry once, not on every speaker event.
      retrySoon=retry&&ids.includes(null);
      this.changed();
    }catch(error){
      const code=error instanceof Error?error.message:'';
      if(code==='WECHAT_VOICE_IDENTITY'&&canRebind&&call===this.mapping&&this.joined&&this.roomId===roomId&&Date.now()>=(call.rebindAfter??0)){
        // A server restart or background expiry (>15m) invalidates the in-memory
        // presence nonce while the native WeChat audio call keeps running. Re-attest
        // identity via ticket() without disrupting or rejoining wx.joinVoIPChat.
        call.rebindAfter=Date.now()+60_000;
        try{
          const fresh=await this.ticket(roomId);
          if(call===this.mapping&&this.joined&&this.roomId===roomId){
            call.nonceStr=fresh.nonceStr;
            rebound=true;
          }
        }catch(rebindError){
          const rebindCode=rebindError instanceof Error?rebindError.message:'';
          if(call===this.mapping&&!TRANSIENT_VOICE_ERROR.test(rebindCode)){this.identities.clear();this.changed();}
          else if(call===this.mapping)retryDelay=5_000;
        }
      }else if(TRANSIENT_VOICE_ERROR.test(code)){
        // Preserve already-verified speaker badges during transient network blips.
        retryDelay=5_000;
      }else if(call===this.mapping){
        // Servers predating scoped mapping or explicit refusal cannot resolve speakers.
        // Never fall back to an unscoped GET or break a working native call.
        this.identities.clear();this.changed();
      }
    }finally{
      call.busy=false;
      if(call===this.mapping){
        if(rebound||openIdList!==this.memberIds)void this.refreshIdentities(!rebound||retry,!rebound);
        else{
          call.timer=setTimeout(()=>void this.refreshIdentities(!retrySoon),retryDelay??(retrySoon?1500:45000));
          call.timer.unref?.();
        }
      }
    }
  }
  private clearMapping(){
    const call=this.mapping;
    this.mapping=undefined;
    this.identities.clear();
    if(!call)return;
    clearTimeout(call.timer);
    if(this.roomId&&this.resolveMembers){
      void this.resolveMembers(this.roomId,{nonceStr:call.nonceStr,openIdList:[],leave:true}).catch(()=>{});
    }
  }
  private mode:MicMode='open';
  private wantedMuted=true;
  private wantedSpeaker=false;
  private applying?:Promise<void>;
  private hidden=false;
  get micMode(){return this.mode;}
  async setMicMode(mode:MicMode){
    if(mode===this.mode)return;
    this.mode=mode;
    if(mode!=='open'){
      this.resumeMuted=true;
      this.wantedMuted=true;
      if(this.joined)await this.setMicrophoneMuted(true);
    }
  }
  private resumeAfterInterrupt=false;
  private resumeMuted=false;
  private resumeDeafened=false;
  private retryAt=0;
  private roomId?:string;
  private count=0;
  private epoch=0;
  private busy=false;
  private nativeJoinStarted=false;
  private nativeOutstanding=false;
  private cleanupFailed=false;
  private exiting?:Promise<void>;
  constructor(private wx:NativeVoiceRuntime,private ticket:(roomId:string)=>Promise<VoiceTicket>,private changed:()=>void,private enabled=true,private resolveMembers?:ResolveMembers){
    if(!enabled)return;
    wx.onVoIPChatMembersChanged?.(event=>{if(this.joined){
      this.memberIds=[...event.openIdList];
      for(const id of this.identities.keys())if(!this.memberIds.includes(id))this.identities.delete(id);
      this.members=this.memberIds.length;this.speakerIds=this.speakerIds.filter(id=>this.memberIds.includes(id));
      this.speakers=this.speakerIds.length;changed();void this.refreshIdentities();
    }});
    wx.onVoIPChatSpeakersChanged?.(event=>{if(this.joined){this.speakerIds=[...event.openIdList];this.speakers=this.speakerIds.length;changed();}});
    wx.onVoIPChatInterrupted?.(()=>{if(this.joined){this.resumeAfterInterrupt=this.hidden;this.resumeMuted=this.microphoneMuted;this.resumeDeafened=this.speakerMuted;}this.epoch++;this.nativeOutstanding=false;this.nativeJoinStarted=false;this.reset();this.notice=this.resumeAfterInterrupt?'系统已暂停语音，返回游戏后恢复':'语音已中断，请重新加入';changed();});
  }
  syncRoom(id:string|undefined,count:number){
    if(id!==this.roomId || count>10&&this.count<=10)void this.leave();
    this.roomId=id;this.count=count;
  }
  private reset(){this.applying=undefined;this.wantedMuted=true;this.wantedSpeaker=false;this.clearMapping();this.memberIds=[];this.speakerIds=[];this.joined=false;this.microphoneMuted=true;this.speakerMuted=false;this.members=0;this.speakers=0;}
  async join(microphoneMuted=false,speakerMuted=false){
    if(!this.enabled)throw Error('当前版本不支持实时语音');
    if(this.busy||this.joined)return;
    if(Date.now()<this.retryAt){this.notice='语音请求过于频繁，请约1分钟后重试';this.changed();return;}
    if(this.nativeOutstanding||this.cleanupFailed)throw Error('上次语音操作尚未确认结束，请关闭小游戏后重新进入');
    if(!this.roomId)throw Error('请先加入真实游戏房间');
    if(this.count>10)throw Error('微信原生语音每房最多10人，11～12人牌局不提供原生语音');
    if(!this.wx.joinVoIPChat||!this.wx.authorize)throw Error('当前环境不支持微信原生语音，请用手机微信测试');
    this.resumeAfterInterrupt=false;
    this.wantedMuted=microphoneMuted||this.mode!=='open';
    this.wantedSpeaker=speakerMuted;
    this.busy=true;const epoch=++this.epoch,roomId=this.roomId;
    this.notice='正在加入微信语音';this.changed();
    try{
      await this.exiting;
      if(epoch!==this.epoch)return;
      if(typeof this.wx.requirePrivacyAuthorize!=='function')throw Error('无法核验隐私授权，请更新微信后再开启语音。');
      await invoke<void>(cb=>this.wx.requirePrivacyAuthorize!(cb),300000);
      if(epoch!==this.epoch)return;
      await invoke<void>(cb=>this.wx.authorize!({...cb,scope:'scope.record'}));
      if(epoch!==this.epoch)return;
      if(!this.wx.exitVoIPChat)throw Error('当前微信无法安全退出语音，请更新微信后重试。');
      const {groupId,nonceStr,timeStamp,signature}=await this.ticket(roomId);
      if(epoch!==this.epoch)return;
      microphoneMuted=this.wantedMuted;
      if(this.mode!=='open'&&!this.wx.updateVoIPChatMuteConfig)throw Error('请更新微信后再使用麦序语音');
      this.nativeJoinStarted=true;
      this.nativeOutstanding=true;
      const result=await invoke<{openIdList?:string[]}>(cb=>this.wx.joinVoIPChat!({groupId,nonceStr,timeStamp,signature,roomType:'voice',muteConfig:{muteMicrophone:microphoneMuted,muteEarphone:speakerMuted},success:value=>{
        if(epoch!==this.epoch){
          this.exiting=invoke<void>(exit=>this.wx.exitVoIPChat!(exit))
            .catch(()=>{this.cleanupFailed=true;this.notice='语音退出未确认，请关闭小游戏检查麦克风';})
            .finally(()=>{this.nativeOutstanding=false;this.exiting=undefined;this.changed();});
        }else this.nativeOutstanding=false;
        cb.success(value);
      },fail:error=>{this.nativeOutstanding=false;cb.fail?.(error);}}));
      if(epoch!==this.epoch)return;
      this.joined=true;this.memberIds=[...(result.openIdList??[])];this.members=result.openIdList?.length??1;this.microphoneMuted=microphoneMuted;this.speakerMuted=speakerMuted;
      // Explicitly apply both directions after joining, rather than assuming join defaults took effect.
      if(this.wx.updateVoIPChatMuteConfig || this.wantedMuted!==microphoneMuted)await this.applyConfig(true);
      if(epoch===this.epoch&&this.resolveMembers){this.mapping={nonceStr,busy:false};void this.refreshIdentities();}
    }catch(error){
      if(epoch===this.epoch){
        await this.leave();
        if(this.cleanupFailed)throw error; // Preserve the warning that the microphone may still be open.
        if(error instanceof Error&&error.message==='RATE_LIMITED'){
          this.retryAt=Date.now()+60000;this.notice='语音请求过于频繁，请约1分钟后重试';
        }else this.notice=error instanceof Error?error.message:'语音加入失败';
        throw error;
      }
    }
    finally{this.nativeJoinStarted=false;this.busy=false;this.changed();}
  }
  async foreground(visible:boolean){
    this.hidden=!visible;
    if(!visible&&this.mode==='hold')await this.setMicrophoneMuted(true);
    if(visible&&this.joined)void this.refreshIdentities();
    if(!visible||!this.resumeAfterInterrupt)return;
    const microphone=this.resumeMuted,speaker=this.resumeDeafened;
    await this.join(microphone,speaker);
  }
  async toggleMicrophone(){
    if(this.mode!=='open')throw Error(this.mode==='hold'?'轮到你时请按住发言':'当前仅可收听');
    await this.setMicrophoneMuted(!this.wantedMuted);
  }
  async setMicrophoneMuted(muted:boolean){
    if(!this.joined)return;
    this.wantedMuted=muted||this.mode==='listen'||(this.hidden&&this.mode==='hold');
    await this.applyConfig();
  }
  async toggleSpeaker(){
    if(!this.joined)return;
    this.wantedSpeaker=!this.wantedSpeaker;
    await this.applyConfig();
  }

  // Keep exactly one native update in flight. A release changes the desired
  // state even if the preceding unmute has not yet been acknowledged.
  private applyConfig(force=false):Promise<void>{
    if(this.applying)return this.applying;
    const epoch=this.epoch;
    const drain=async()=>{
      try{
        while(epoch===this.epoch&&this.joined&&(force||this.microphoneMuted!==this.wantedMuted||this.speakerMuted!==this.wantedSpeaker)){
          force=false;
          const microphone=this.wantedMuted,speaker=this.wantedSpeaker;
          if(!this.wx.updateVoIPChatMuteConfig)throw Error('当前微信无法安全控麦，已退出语音');
          this.nativeOutstanding=true;
          await invoke<void>(cb=>this.wx.updateVoIPChatMuteConfig!({...cb,muteConfig:{muteMicrophone:microphone,muteEarphone:speaker},
            success:()=>{
              if(epoch!==this.epoch)void this.leave().finally(()=>{this.nativeOutstanding=false;});
              else this.nativeOutstanding=false;
              cb.success();
            },
            fail:error=>{this.nativeOutstanding=false;cb.fail?.(error);},
          }),2000);
          if(epoch!==this.epoch)return;
          this.microphoneMuted=microphone;this.speakerMuted=speaker;
          this.changed();
        }
      }catch(error){
        if(epoch===this.epoch&&!this.busy)await this.leave();
        throw error;
      }finally{if(epoch===this.epoch)this.applying=undefined;}
    };
    if(!force&&this.microphoneMuted===this.wantedMuted&&this.speakerMuted===this.wantedSpeaker)return Promise.resolve();
    return this.applying=drain();
  }
  async leave(){
    this.resumeAfterInterrupt=false;
    // Authorization and ticket requests can be cancelled without a native call to clean up.
    const active=this.joined||this.nativeJoinStarted||this.nativeOutstanding||this.cleanupFailed;this.epoch++;this.reset();this.notice='未加入微信语音';
    if(active&&!this.exiting){
      this.exiting=invoke<void>(cb=>this.wx.exitVoIPChat!(cb)).then(()=>{this.cleanupFailed=false;}).catch(()=>{this.cleanupFailed=true;this.notice='语音退出未确认，请关闭小游戏检查麦克风';}).finally(()=>{this.exiting=undefined;this.changed();});
    }
    await this.exiting;
  }
  rows(){return [
    ...(!this.enabled ? [{id:'guide:voice',text:'当前小游戏版本不支持实时语音，5–12 人牌局照常进行；需要内置语音时请全员转到网页版。'}] : this.voiceRows()),
  ];}
  private voiceRows(){return [
    {id:'guide:voice',text:this.cleanupFailed?this.message:!this.roomId?'入房后可加入微信原生语音':this.count>10?'本房为'+this.count+'人局；微信原生语音最多10人。需要内置语音时，请全员转到网页版。':this.message},
    {id:'guide:voice-scope',text:'仅同房小游戏玩家互通，与网页声网语音不互通；语音连接或权限失败不影响对局。'},
    ...(this.cleanupFailed?[{id:'voice:leave',text:'重试退出语音；仍失败请关闭小游戏'}]:this.roomId&&this.count<=10?(this.joined?[
      {id:'guide:voice-members',text:`语音成员 ${this.members} 人 · 正在说话 ${this.speakers} 人`},
      this.mode!=='open'?{id:'guide:microphone',text:this.mode==='hold'?'回到对局按住发言':'当前仅可收听'}:{id:'voice:microphone',text:this.microphoneMuted?'开启麦克风':'关闭麦克风'},
      {id:'voice:speaker',text:this.speakerMuted?'恢复收听':'暂停收听'},
      {id:'voice:leave',text:'退出微信语音'},
    ]:[{id:'voice:join',text:this.busy?'正在连接…':this.mode==='open'?'开启微信语音（直接开麦）':'加入微信语音（静音）'}]):[]),
  ];}
}

