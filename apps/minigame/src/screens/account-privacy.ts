import {maskInput} from '../ui/input.js';
import type {User} from '@avalon/contracts';
import type {ScreenModel} from '../ui/widgets.js';

const options = {
  profile: {
    label: '删除资料',
    effect: '重置头像和昵称，清除游戏保存的微信头像、常用设置和选角偏好。历史对局改用默认昵称，保留账号、战绩和消息。',
    success: '资料已删除，账号和战绩已保留。请重新登录。',
  },
  messages: {
    label: '删除消息',
    effect: '从服务器删除你发出的私信，保留对方发来的消息、你的账号和战绩。房间消息仅实时转发，无法撤回其他设备已收到的内容。',
    success: '你发出的私信已删除。请重新登录。',
  },
  account: {
    label: '注销账号',
    effect: '永久删除账号、资料、好友关系和关联私信。历史战绩按局匿名保留，无法再登录该账号。其他设备已收到的房间消息无法撤回。',
    success: '账号已注销，历史战绩已匿名化。',
  },
} as const;

type Action = keyof typeof options;
export type PrivacyRequest = {
  action: Action;
  expectedUserId: string;
  confirm: typeof options[Action]['label'];
} & ({passphrase: string} | {code: string});

export class AccountPrivacy {
  private action?: Action;
  private passphrase = '';
  private acknowledged = false;

  constructor(readonly owner: Pick<User,'id'|'nickname'|'playerCode'|'hasPassphrase'>) {}

  clear() {
    this.passphrase = '';
    this.acknowledged = false;
  }

  choose(id: string) {
    this.clear();
    this.action = (Object.keys(options) as Action[]).find(key => id === 'privacy:' + key);
  }

  async verify(input: () => Promise<string | undefined>) {
    if (!this.action) return;
    if (this.owner.hasPassphrase) this.passphrase = (await input()) ?? '';
    else this.acknowledged = !this.acknowledged;
  }

  model(underlay?: ScreenModel): ScreenModel {
    const choice = this.action && options[this.action];
    const ready = this.owner.hasPassphrase ? !!this.passphrase : this.acknowledged;
    const rows = [{id:'privacy:identity',text:`玩家 ID ${this.owner.playerCode ?? this.owner.id} · ${this.owner.nickname}`}];
    if (choice) {
      rows.push({id:'privacy:effect',text:choice.effect}, {id:'privacy:warning',text:'操作不可撤销，所有设备将退出登录。'},
        {id:'privacy:proof',text:this.owner.hasPassphrase ? '验证当前账号口令' : '确认后将使用当前微信身份验证本人。'},
        {id:'privacy:verify',text:this.owner.hasPassphrase ? (ready ? maskInput(this.passphrase) : '输入当前账号口令') : (ready ? '✓ 已了解操作后果' : '我已了解操作后果')},
        {id:'privacy:cancel',text:'取消'}, {id:'privacy:submit',text:'确认' + choice.label});
    } else {
      for (const [key,option] of Object.entries(options)) rows.push({id:'privacy:' + key,text:option.label});
      rows.push({id:'privacy:help',text:'如需帮助，可在指引中查看开发者联系方式。'}, {id:'privacy:contract',text:'查看隐私保护指引'});
    }
    return {title:choice ? choice.label : '隐私与注销', rows, web:{
      page:'sheet', background:'library', backId:'privacy:close', underlay,
      document:{kind:'privacy',modal:true,privacy:{confirming:!!choice,ready,requiresPassphrase:!!this.owner.hasPassphrase}},
    }};
  }

  async submit(login: () => Promise<string>, send: (request: PrivacyRequest) => Promise<{ok:true}>) {
    const action = this.action;
    if (!action || !(this.owner.hasPassphrase ? this.passphrase : this.acknowledged)) return;
    const phrase = this.passphrase;
    this.clear();
    const proof = this.owner.hasPassphrase ? {passphrase:phrase} : {code:await login()};
    const result = await send({action,expectedUserId:this.owner.id,confirm:options[action].label,...proof});
    if (result.ok !== true) throw Error('NETWORK_RESPONSE');
    return options[action].success;
  }
}
