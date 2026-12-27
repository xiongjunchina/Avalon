export class InviteInbox {
  private pending?: { code: string; sender?: string; senderAvatar?: string };
  private dismissed = false;
  get code() { return this.pending?.code; }
  get senderAvatar() { return this.pending?.senderAvatar; }
  get bannerVisible() { return Boolean(this.pending && !this.dismissed); }
  receive(raw: string | undefined, sender?: string, senderAvatar?: string): boolean {
    if (!raw) return false;
    let decoded = raw;
    if (decoded.includes('%')) {
      try { decoded = decodeURIComponent(decoded); } catch { /* keep raw if malformed percent sequence */ }
    }
    const code = decoded.trim();
    if (!code || code.length > 200) return false;
    this.pending = { code, ...(sender ? { sender } : {}), ...(senderAvatar ? { senderAvatar } : {}) };
    this.dismissed = false;
    return true;
  }
  dismissBanner(): void {
    if (this.pending) this.dismissed = true;
  }
  label(): string | undefined {
    if (!this.pending) return undefined;
    return `${this.pending.sender ?? '好友'} 邀请你加入房间${/^\d{6}(?:@|$)/.test(this.pending.code)?' '+this.pending.code.slice(0,6):''}`;
  }
  take(): string | undefined { const code = this.pending?.code; this.pending = undefined; this.dismissed = false; return code; }
}
