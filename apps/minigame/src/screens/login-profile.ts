import type { User } from '@avalon/contracts';
import { AVATAR_CATEGORIES, BUILTIN_AVATARS, type AvatarCategoryId } from '../../../web/src/avatar-catalog.js';
import type { WechatProfile } from '../platform/wechat-profile.js';
import type { WebDocument } from '../ui/web-document.js';
import type { PlayerExtras } from './player-extras.js';

type Draft = NonNullable<WebDocument['profileDraft']>;
export const LOGIN_PROFILE_NOTICE = '昵称和头像将交由微信或阿里云进行内容安全检测，通过后才会展示。';

/** A guest can discard the editor independently of the last confirmed selection. */
export class LoginProfile {
  selection?: 'wechat' | 'custom';
  draft?: Draft;
  editor?: Draft;
  category: AvatarCategoryId = 'chibi';
  privacyReady = false;
  awaitTap = false;

  useWechat(profile: WechatProfile) {
    this.selection = 'wechat';
    this.awaitTap = false;
    this.draft = { nickname: profile.nickname, avatar: 'leaf', avatarUrl: null, wechatAvatarUrl: profile.avatarUrl };
  }

  edit() {
    this.awaitTap = false;
    this.category = 'chibi';
    this.editor = this.draft ? { ...this.draft } : { nickname: '', avatar: 'leaf' };
  }

  choose(id: string) {
    if (!this.editor) return;
    const category = AVATAR_CATEGORIES.find(item => id === 'profile:category:' + item.id);
    if (category) this.category = category.id;
    const avatar = BUILTIN_AVATARS.find((_, i) => id === 'profile:builtin:' + i);
    if (avatar) this.setAvatar(avatar.src);
  }

  setAvatar(url: string) {
    if (this.editor) Object.assign(this.editor, { avatarUrl: url, wechatAvatarUrl: null });
  }

  confirm() {
    if (!this.editor) return;
    this.editor.nickname = this.editor.nickname.trim();
    if (!this.editor.nickname && !this.editor.avatarUrl && !this.editor.wechatAvatarUrl) {
      this.reset();
      return;
    }
    this.draft = this.editor;
    this.selection = 'custom';
    this.editor = undefined;
  }

  reset() {
    this.selection = this.draft = this.editor = undefined;
    this.awaitTap = false;
  }

  /** Registration already saved the nickname. Only a freshly created account may receive the avatar. */
  async saveAvatar(result: { user: User; newlyCreated?: boolean }, api: Pick<PlayerExtras, 'updateProfile'>) {
    const draft = this.draft;
    if (result.newlyCreated !== true || result.user.mustChangePassphrase || !draft ||
        (!draft.avatarUrl && !draft.wechatAvatarUrl)) return result.user;
    const saved = await api.updateProfile({ ...draft, nickname: result.user.nickname, avatar: result.user.avatar ?? 'leaf' });
    if (saved.user.id !== result.user.id) throw Error('SESSION_IDENTITY_CHANGED');
    return saved.user;
  }
}
