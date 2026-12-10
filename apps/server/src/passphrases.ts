import { DomainError } from './store.js';

/** Require letters and digits; preserve optional symbols, spaces and Unicode exactly. */
export function validatePassphrase(passphrase: string, playerCode: string): void {
  const lower = passphrase.toLowerCase();
  const common = ['password','password1','password123','qwertyui','qwerty123','qwerty1234','abcdefgh','abcdefghi','iloveyou','letmein123','admin123','admin1234','88888888','00000000'];
  const sequence = ['01234567890123456789','98765432109876543210','abcdefghijklmnopqrstuvwxyz','zyxwvutsrqponmlkjihgfedcba'];
  if (passphrase.length < 8 || passphrase.length > 64 || !/[A-Za-z]/.test(passphrase)
    || !/[0-9]/.test(passphrase) || /\p{Cc}/u.test(passphrase) || /^(.{1,4})\1+$/.test(lower)
    || common.includes(lower) || sequence.some(s => s.includes(lower))
    || lower.includes(playerCode)) throw new DomainError('PASSPHRASE_WEAK',400);
}

type Bucket = { start: number; attempts: number; failures: number; blockedUntil: number };
/** Bounded online-guessing control. Account cooling spans source IPs. No secrets stored. */
export class LoginAttempts {
  private buckets = new Map<string,Bucket>();
  constructor(private now: () => number = Date.now) {}
  private bucket(key: string): Bucket {
    const now = this.now();
    let value = this.buckets.get(key);
    if (!value || now - value.start >= 60_000) {
      if (this.buckets.size >= 5000) {
        for (const [k,b] of this.buckets) if (now - b.start >= 60_000 && now >= b.blockedUntil) this.buckets.delete(k);
        if (this.buckets.size >= 5000 && !this.buckets.has(key)) throw new DomainError('LOGIN_COOLDOWN',429);
      }
      value = { start: now, attempts: 0, failures: 0, blockedUntil: value?.blockedUntil ?? 0 };
      this.buckets.set(key,value);
    }
    return value;
  }
  begin(account: string, ip: string): void {
    const entries: [Bucket,number][] = [[this.bucket('global'),240],[this.bucket('ip:'+ip),30],[this.bucket('account:'+account),12]];
    const now = this.now();
    if (entries.some(([b,max]) => b.attempts >= max || b.blockedUntil > now)) throw new DomainError('LOGIN_COOLDOWN',429);
    for (const [b] of entries) b.attempts++;
  }
  failure(account: string, ip: string): void {
    for (const key of ['account:'+account,'ip:'+ip]) {
      const b = this.bucket(key); b.failures++;
      if (b.failures >= 5) b.blockedUntil = this.now() + Math.min(5*60_000,15_000*2**Math.min(4,b.failures-5));
    }
  }
  success(account: string, ip: string): void {
    // Successful proof ends a consecutive-failure streak, while hard attempt
    // budgets remain in place even for a source holding another valid account.
    for(const key of ['account:'+account,'ip:'+ip]) {
      const b=this.buckets.get(key); if(b){b.failures=0;b.blockedUntil=0;}
    }
  }
  clearAccount(account: string): void { this.buckets.delete('account:'+account); }
}
