import { CONTENT_SAFETY_PRIVACY_NOTICE } from '../../../web/src/content-safety-copy.js';

export interface PrivacyRuntime {
 onNeedPrivacyAuthorization?(callback:(resolve:(result:{event:'agree'|'disagree'|'exposureAuthorization'})=>void)=>void):void;
 openPrivacyContract?(options:{success():void;fail():void}):void;
 showModal?(options:{title:string;content:string;confirmText:string;cancelText:string;success(result:{confirm:boolean}):void;fail():void}):void;
}

export function installPrivacyAuthorization(wx:PrivacyRuntime){
 if(!wx.onNeedPrivacyAuthorization||!wx.showModal)return;
 wx.onNeedPrivacyAuthorization(resolve=>{
  let finished=false;
  const finish=(event:'agree'|'disagree')=>{if(!finished){finished=true;resolve({event});}};
  const consent=()=>wx.showModal!({title:'隐私保护指引',content:'微信身份用于登录和保存战绩。主动加入语音时会开麦，切到后台可能保持通话。相册或拍摄的图片用于头像。'+CONTENT_SAFETY_PRIVACY_NOTICE+'是否同意指引并继续本次操作？',confirmText:'同意继续',cancelText:'拒绝',success:r=>finish(r.confirm?'agree':'disagree'),fail:()=>finish('disagree')});
  resolve({event:'exposureAuthorization'});
  wx.showModal!({title:'隐私保护指引',content:'请阅读本游戏的隐私保护指引。拒绝后仍可浏览规则和单人试玩。',confirmText:'查看指引',cancelText:'拒绝',success:r=>{
   if(!r.confirm){finish('disagree');return;}
   if(!wx.openPrivacyContract){finish('disagree');return;}
   wx.openPrivacyContract({success:consent,fail:()=>finish('disagree')});
  },fail:()=>finish('disagree')});
 });
}

export function authorizeWechatLogin(wx: {
  requirePrivacyAuthorize?(options: {success(): void; fail(error: unknown): void}): void;
}, accepted: boolean): Promise<void> {
  if (!accepted) return Promise.reject(Error('WECHAT_CONSENT_REQUIRED'));
  return new Promise<void>((resolve, reject) => {
    if (!wx.requirePrivacyAuthorize) return reject(Error('WECHAT_PRIVACY_UNAVAILABLE'));
    wx.requirePrivacyAuthorize({success: () => resolve(), fail: () => reject(Error('WECHAT_PRIVACY_DENIED'))});
  });
}

export function showLoginDocument(wx: PrivacyRuntime, privacy: boolean): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const fail = () => reject(Error('WECHAT_PRIVACY_UNAVAILABLE'));
    if (privacy) {
      if (!wx.openPrivacyContract) return fail();
      wx.openPrivacyContract({success: () => resolve(), fail});
    } else {
      if (!wx.showModal) return fail();
      wx.showModal({
        title: '游戏用户协议',
        content: '同意后使用当前微信身份登录《嘻游.谁是真悟空》。首次登录将创建游戏账号，用于联机对局和保存战绩。请妥善保管账号口令，尊重其他玩家，不得冒用他人身份、作弊或发布违规内容。你可退出登录，也可以不登录，直接浏览规则或单人试玩。',
        confirmText: '知道了', cancelText: '返回', success: () => resolve(), fail,
      });
    }
  });
}
