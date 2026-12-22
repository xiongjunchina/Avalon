import {maskInput} from '../ui/input.js';
import type {User} from '@avalon/contracts';
import type {ScreenModel} from '../ui/widgets.js';

export type PrivateInput=(label:string,maxLength?:number,options?:{secret?:boolean})=>Promise<string|undefined>;
type Target=Pick<User,'id'|'nickname'|'playerCode'>;
export function newAccountPassphraseReminder(user:User,underlay?:ScreenModel):ScreenModel{
  return {title:'记住你的玩家 ID',rows:[
    {id:'newAccount:identity',text:`${user.nickname} · 玩家 ID ${user.playerCode??''}`},
    {id:'newAccount:help',text:'设置一个账号口令，以后可用玩家 ID 恢复账号，或在其他设备登录。现在也可以跳过，稍后到个人中心设置。'},
    {id:'newAccount:now',text:'现在设置'},
    {id:'newAccount:later',text:'稍后设置'},
  ],web:{page:'sheet',background:'library',backId:'newAccount:later',document:{kind:'passphrase-reminder',modal:true,user},underlay}};
}
/** Drafts live only in memory; models and persistent account shortcuts contain no phrase. */
export class PassphraseForm {
  private phrase='';
  private confirmation='';
  constructor(readonly target:Target,readonly mode:'self'|'admin'='self',readonly forced=false){}
  clear(){this.phrase='';this.confirmation='';}
  confirmationMismatch(value:string){return value!==''&&!this.phrase.startsWith(value);}
  model(underlay?:ScreenModel):ScreenModel{
    const admin=this.mode==='admin';
    return {title:admin?'重置玩家口令':this.forced?'设置自己的私密口令':'账号口令',rows:[
      {id:'passphrase:target',text:`${this.target.nickname} · 玩家 ID ${this.target.playerCode??''}`},
      {id:'passphrase:input',text:admin?'输入临时口令':'输入新口令'},
      {id:'passphrase:confirm',text:'再次输入确认'},
      {id:'passphrase:submit',text:admin?'确认重置口令':'保存私密口令'},
      ...(this.forced?[{id:'passphrase:logout',text:'退出登录'}]:[{id:'passphrase:cancel',text:'取消'}]),
    ],web:{page:'sheet',background:'library',...(this.forced?{}:{backId:'passphrase:cancel'}),
      document:{kind:'passphrase',modal:true,passphrase:{mode:this.mode,forced:this.forced,
        nickname:this.target.nickname,playerCode:this.target.playerCode??'',hasInput:!!this.phrase,hasConfirmation:!!this.confirmation,
        inputMask:maskInput(this.phrase),confirmationMask:maskInput(this.confirmation),
        mismatch:!!this.confirmation&&this.confirmation!==this.phrase}},
      ...(!this.forced&&underlay?{underlay}:{})}};
  }
  async handle(id:string,input:PrivateInput,submit:(phrase:string)=>Promise<unknown>):Promise<'saved'|'cancel'|'logout'|void>{
    if(id==='passphrase:cancel'){if(!this.forced){this.clear();return 'cancel';}return;}
    if(id==='passphrase:logout'){this.clear();return 'logout';}
    if(id==='passphrase:input'||id==='passphrase:confirm'){
      const value=await input(id==='passphrase:confirm'?'再次输入口令':this.mode==='admin'?'临时口令（≥8位，含字母和数字）':'新私密口令（≥8位，含字母和数字）',64,{secret:true});
      if(value!==undefined){if(id==='passphrase:input')this.phrase=value;else this.confirmation=value;}
      return;
    }
    if(id!=='passphrase:submit')return;
    if(this.phrase.length>64)throw Error('口令过长，请适当缩短。');
    if(this.phrase.length<8||!/[A-Za-z]/.test(this.phrase)||!/[0-9]/.test(this.phrase))throw Error('口令≥8位，须含字母和数字，可使用符号。');
    if(/[\u0000-\u001f\u007f-\u009f]/.test(this.phrase))throw Error('口令不能包含控制字符。');
    if(this.phrase!==this.confirmation)throw Error('两次输入的口令不一致，请重新确认。');
    await submit(this.phrase);this.clear();return 'saved';
  }
}
