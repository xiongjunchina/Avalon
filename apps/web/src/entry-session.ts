import { invitationKey } from '../../../packages/contracts/src/room-join.js';
import {looksLikeRoomNumber, type User} from '@avalon/contracts';
import { api } from './api';
import { type KnownAccount } from './known-accounts';

export interface EntrySessionInput {
  nickname: string;
  playerCode?: string;
  recoveryCode?: string;
  passphrase?: string;
  account?: KnownAccount;
  roomKey?: string;
}
interface EntryIdentity { user: User; roomId: string | null }

/** Keep the destination separate from the player's nickname before registration. */
export function entryRoomKey(value: string): string {
  const trimmed=value.trim().normalize('NFKC');
  if(/^[1-9]\d{5}$/.test(trimmed))return trimmed;
  try{
    const url=new URL(trimmed);
    const invite=invitationKey(url.searchParams.get('invite'));
    if(['http:','https:'].includes(url.protocol)&&invite&&invite.length<=200)return invite;
  }catch{ /* A room number is not a URL. */ }
  throw Error('INVALID_ROOM_ENTRY');
}

/** Keeps a registration attempt stable until its account and current room have both been restored. */
export class EntrySession {
  private pending: Promise<EntryIdentity> | null = null;
  private registration: { nickname: string; id: string } | undefined;
  private savedUser: User | undefined;
  constructor(private options: {
    request: typeof api;
    knownAccounts: () => KnownAccount[];
    remember: (user: User, recoveryCode?: string) => void;
    forget?: (playerCode: string) => void;
    registrationId: () => string;
    changed?: () => void;
  }) {}

  authenticate(input: EntrySessionInput): Promise<EntryIdentity> {
    if (this.pending) return this.pending;
    const task = this.restore(input);
    this.pending = task;
    void task.then(() => { this.pending = null; }, () => { this.pending = null; });
    return task;
  }

  private async restore(input: EntrySessionInput): Promise<EntryIdentity> {
    const nickname = input.nickname.trim();
    const accounts = this.options.knownAccounts();
    const previous = !input.playerCode && this.savedUser?.nickname === nickname ? this.savedUser : undefined;
    const account = input.account ?? (input.playerCode ? accounts.find(account => account.playerCode === input.playerCode) : undefined);
    const playerCode = input.playerCode ?? account?.playerCode;
    const expectedUserId = previous?.id ?? account?.id;
    const passphrase=input.passphrase;
    const recoveryCode = passphrase===undefined?(input.recoveryCode?.trim() || account?.recoveryCode):undefined;
    let user: User;
    if(previous){
      user=previous;
    }else if (playerCode) {
      // A saved public number is not proof of ownership. It can only continue
      // the very same active session, or be accompanied by a private key.
      if(!passphrase&&!recoveryCode){
        try{
          const current=await this.options.request<EntryIdentity>('/me');
          if(current.user.playerCode===playerCode&&(!expectedUserId||current.user.id===expectedUserId)){
            this.options.remember(current.user);return current;
          }
        }catch(err){
          if(!(err instanceof Error)||err.message!=='UNAUTHENTICATED')throw err;
        }
        throw Error('ACCOUNT_RECOVERY_REQUIRED');
      }
      try {
        ({ user } = await this.options.request<{ user: User }>('/sessions/switch', {
          playerCode, ...(passphrase!==undefined?{passphrase}:{recoveryCode}), ...(expectedUserId ? { expectedUserId } : {}),
        }));
      } catch (err) {
        if (err instanceof Error && err.message === 'ACCOUNT_CODE_CHANGED' && (input.account || account)) {
          this.options.forget?.(playerCode);
        }
        throw err;
      }
    } else {
      if(looksLikeRoomNumber(nickname))throw Error('NICKNAME_LOOKS_LIKE_ROOM_CODE');
      if (this.registration?.nickname !== nickname) this.registration = { nickname, id: this.options.registrationId() };
      const created=await this.options.request<{user:User;recoveryCode?:string}>('/sessions/guest', {
        nickname, registrationId: this.registration.id, forceNew:true, ...(input.roomKey ? { roomKey: input.roomKey } : {}),
      });
      user=created.user;
      this.options.remember(user,created.recoveryCode);
    }
    // A successful POST already created/restored the identity even if the next network request fails.
    this.savedUser = user;
    if(playerCode||previous)this.options.remember(user,passphrase===undefined?recoveryCode:undefined);
    if(!previous)this.options.changed?.();
    const identity = await this.options.request<EntryIdentity>('/me');
    if(identity.user.id!==user.id)throw Error('SESSION_IDENTITY_CHANGED');
    this.options.remember(identity.user);
    return identity;
  }
}
