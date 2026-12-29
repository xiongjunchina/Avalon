import type { DedicatedRoom, PlayerCodeReservation } from '@avalon/contracts';

export async function reclaimDedicatedRoom(
  room: DedicatedRoom,
  request: (path:string,body:object)=>Promise<unknown>,
  confirm: (prompt:string)=>Promise<boolean>,
) {
  if (room.activeRoomId || !await confirm(`回收专属房【${room.code} · ${room.name}】？${room.managerName} 将失去开桌权限。房号转入待分配，新房主不会继承原配置或密码。历史战绩和复盘保留。`)) return false;
  await request(`/dedicated-rooms/${room.id}/reclaim`,{code:room.code,managerId:room.managerId});
  return true;
}

export async function reclaimPlayerCode(
  entry: PlayerCodeReservation,
  request: (path:string,body:object)=>Promise<{newCode:string|null}>,
  confirm: (prompt:string)=>Promise<boolean>,
) {
  const {code,userId,assignmentId,state,nickname}=entry;
  if (!userId || !assignmentId || state==='reserved') return;
  const effect=state==='assigned'?'原玩家将自动获得一个普通仙友码，请通知对方用新码找回账号。':'这是历史旧号，玩家当前仙友码不变。';
  if (!await confirm(`回收${nickname}的靓号【${code}】？${effect} 账号、战绩和复盘保留。`)) return;
  const {newCode}=await request(`/player-codes/${code}/reclaim`,{userId,assignmentId,state});
  return `靓号 ${code} 已回收，可重新分配。`+(newCode?`${nickname} 的新仙友码为 ${newCode}。`:'原玩家当前仙友码未变。');
}

export function adminRoomPhaseLabel(phase: string | undefined): string {
  return ({ waiting: '等待入席', playing: '对局进行中', finished: '已结束 · 待续局', closed: '已关闭' } as Record<string, string>)[phase ?? ''] ?? '状态待刷新';
}

export async function closeDedicatedRoomSession(
  room: DedicatedRoom,
  request: (path: string, body: object) => Promise<unknown>,
  confirmClose: (prompt: string) => boolean|Promise<boolean>,
): Promise<boolean> {
  const roomId = room.activeRoomId;
  const effect = room.activePhase === 'playing' ? '当前对局仍在进行，继续将中止本局。' : room.activePhase === 'finished' ? '本局已结束，此操作仅释放本次房间占用。' : '';
  if (!roomId || !await confirmClose(`确认结束专属房【${room.code} · ${room.name}】的本次房间？${effect}在席玩家将返回大厅；专属房号、配置、密码与历史对局均保留，之后可重新开桌。`)) return false;
  await request(`/rooms/${roomId}/kill`, {});
  return true;
}
