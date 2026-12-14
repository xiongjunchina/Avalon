import { guardianSealReceipt } from './identity-presentation';
import { useState } from 'react';
import type { Command, GameView, Player, Team } from '@avalon/contracts';
import { getLiveMissionTeam } from '@avalon/game-core';
import { Modal } from './Modal';
import { PlayerToken } from './PlayerToken';
import { HeartBellControls, HeartBellMessageCard } from './HeartBell';
import { GUARDIAN_TREASURE_DISABLED_REASON } from './treasure-access';

interface TreasureModalProps {
  open: boolean;
  onClose: () => void;
  self: NonNullable<GameView['self']>;
  players: Player[];
  game?: GameView;
  disabled?: boolean;
  send?: (action: Pick<Command, 'type' | 'payload'>) => void;
  treasuresEnabled?: boolean;
  userId?: string;
}

export function TreasureModal({
  open,
  onClose,
  self,
  players,
  game,
  disabled = false,
  send,
  treasuresEnabled = false,
  userId,
}: TreasureModalProps) {
  const [selectedTarget, setSelectedTarget] = useState('');
  const [assassinTarget, setAssassinTarget] = useState('');
  const [selectedFanTarget, setSelectedFanTarget] = useState('');

  if (!open) return null;

  const is8Plus = players.length >= 8;
  const guardianRestricted = self.treasures?.disabledReason === 'guardian_perks';
  const isTreasureModeActive = Boolean(treasuresEnabled && is8Plus && self.treasures?.enabled && !guardianRestricted);
  const nameOf = (id: string) => {
    const p = players.find(x => x.id === id);
    return p ? `${String(p.seat).padStart(2, '0')}号 · ${p.nickname}` : '未知仙友';
  };

  const handleSend = (action: Pick<Command, 'type' | 'payload'>) => {
    if (!send || disabled) return;
    if (action.type !== 'useTreasure' && (game?.phase === 'finished' || game?.phase === 'aborted')) return;
    if (action.type === 'useTreasure') {
      if (!isTreasureModeActive) return;
      const payload = action.payload as Extract<Command, { type: 'useTreasure' }>['payload'];
      const t = self.treasures, targetId = 'targetId' in payload ? payload.targetId : undefined;
      const validOther = !!targetId && targetId !== userId && players.some(p => p.id === targetId);
      const allowed = payload.action === 'tinStaff' ? t?.tinStaff?.available && validOther && !self.merlinCandidates.includes(targetId!)
        : payload.action === 'bambooLots' ? t?.bambooLots?.available
        : payload.action === 'savingHair' ? t?.savingHair?.available
        : payload.action === 'guanyinMirror' ? t?.guanyinMirror?.available && (payload.skip || validOther && game?.rounds.at(-1)?.team.includes(targetId!))
        : payload.action === 'humanBag' ? t?.humanBag?.available && !!targetId && targetId !== game?.captainId && players.some(p => p.id === targetId)
        : payload.action === 'jinguSeal' ? t?.jinguSeal?.available
        : payload.action === 'heartBell' ? t?.heartBell?.available && t.heartBell.targetIds.includes(targetId!)
        : payload.action === 'bananaFan' ? t?.bananaFan?.available && (!payload.armed || !!targetId && !!game && getLiveMissionTeam(game).includes(targetId))
        : false;
      if (!allowed) return;
    }
    send(action);
  };

  const tinStaff = self.treasures?.tinStaff;
  const guanyinMirror = self.treasures?.guanyinMirror;
  const bambooLots = self.treasures?.bambooLots;
  const savingHair = self.treasures?.savingHair;
  const humanBag = self.treasures?.humanBag;
  const jinguSeal = self.treasures?.jinguSeal;
  const sealReceipt = guardianSealReceipt(jinguSeal?.activatedBy, userId);
  const bananaFan = self.treasures?.bananaFan;
  const jinguAllyId = self.treasures?.jinguAllyId;

  return (
    <Modal label="本命法宝" scene="mirror" onClose={onClose}>
      <div className="table-modal-sheet treasure-sheet">
        <div className="table-modal-head">
          <strong className="treasure-sheet-title">📿 本命法宝 · 仙家神兵</strong>
          <button type="button" className="secondary tool-pill" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="treasure-body">
          {isTreasureModeActive && self.treasures?.incomingHeartBell && <div className="treasure-card">
            <h3>同心铃 · 私密传音回看</h3>
            <HeartBellMessageCard message={self.treasures.incomingHeartBell} />
          </div>}
          {/* Case 1: Room did NOT enable 8-12 player treasure mode */}
          {!isTreasureModeActive && self.role !== 'assassin' && (
            <div className="treasure-empty-card">
              <span className="treasure-icon-large">🏮</span>
              <h4>仙家法宝 · 隐而不出</h4>
              <p className="hint">
                {guardianRestricted ? GUARDIAN_TREASURE_DISABLED_REASON : players.length < 8
                  ? '专属法宝需至少 8 人且房间开启法宝模式。红孩儿仍可使用刺客神兵。'
                  : '当前房间未开启【8-12人专属法宝模式】。唯有红孩儿可在终局刺杀阶段祭出火尖枪。'}
              </p>
            </div>
          )}

          {/* Case 2: Assassin (Red Boy) - Available regardless of treasure mode */}
          {self.role === 'assassin' && (
            <div className="treasure-card assassin-card">
              <div className="treasure-card-header">
                <span className="treasure-badge">🗡️ 刺客神兵</span>
                <h3>圣婴大王 · 火尖枪</h3>
              </div>
              <p className="treasure-desc">
                红孩儿成名神兵，三昧真火附着其上。终局刺杀阶段，选定你识破的真大圣孙悟空，一枪定乾坤！刺中真大圣群妖反败为胜；刺错则取经人胜。
              </p>

              {game?.phase === 'assassination' ? (
                <div className="treasure-action-box">
                  <label htmlFor="assassin-lance-target">请选择刺杀目标：</label>
                  <select
                    id="assassin-lance-target"
                    value={assassinTarget}
                    onChange={e => setAssassinTarget(e.target.value)}
                  >
                    <option value="">点击选择刺杀目标仙友</option>
                    {players
                      .filter(p => !self.evilIds.includes(p.id) && p.id !== game.assassinId)
                      .map(p => (
                        <option key={p.id} value={p.id}>
                          {String(p.seat).padStart(2, '0')}号 · {p.nickname}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="treasure-confirm-btn fire-btn"
                    disabled={!assassinTarget || disabled}
                    onClick={() => {
                      if (assassinTarget) {
                        handleSend({ type: 'assassinate', payload: { targetId: assassinTarget } });
                        onClose();
                      }
                    }}
                  >
                    🔥 祭出火尖枪 · 刺杀 {assassinTarget ? nameOf(assassinTarget) : ''}
                  </button>
                </div>
              ) : self.canDecideEarly ? (
                <div className="treasure-action-box">
                  <p className="alert-text">提前刺杀窗口已解锁！你可在此时提前发动刺杀决断：</p>
                  <button
                    type="button"
                    className="treasure-confirm-btn fire-btn"
                    disabled={disabled}
                    onClick={() => {
                      handleSend({ type: 'earlyAssassinationDecision', payload: { attempt: true } });
                      onClose();
                    }}
                  >
                    🗡️ 立即发动提前刺杀
                  </button>
                </div>
              ) : (
                <div className="treasure-status-idle">
                  <p>⏳ 火尖枪蓄势中：待进入终局刺杀阶段（或提前刺杀解锁）时在此刺出。</p>
                </div>
              )}
            </div>
          )}

          {/* Case 3: Treasures mode is active in 8-12 player game */}
          {isTreasureModeActive && (
            <>
              {/* Percival: Tin Staff */}
              {self.role === 'percival' && (
                <div className="treasure-card percival-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">📿 圣僧信物</span>
                    <h3>大唐圣僧 · 九环锡杖</h3>
                  </div>
                  <p className="treasure-desc">
                    如来赐予圣僧之至宝。完成 2 轮任务后，可私密查验 1 位场上仙友的阵营气息。
                    <br />
                    <small className="hint">
                      ※ 排除自己与已知的真假美猴王；若查验目标为黄眉老怪，因其妖气深敛，仍显现为蓝方。
                    </small>
                  </p>

                  {tinStaff?.result ? (
                    <div className="treasure-result-box">
                      <div className="result-label">【锡杖显灵秘录】</div>
                      <div className="result-content">
                        仙友：<strong>{nameOf(tinStaff.result.targetId)}</strong>
                        <br />
                        气息：
                        <strong className={tinStaff.result.team === 'blue' ? 'text-blue' : 'text-red'}>
                          {tinStaff.result.team === 'blue' ? '✨ 取经正道（蓝方）' : '🔥 混世妖魔（红方）'}
                        </strong>
                      </div>
                    </div>
                  ) : tinStaff?.available ? (
                    <div className="treasure-action-box">
                      <label htmlFor="tin-staff-target">请选择查验目标（盲区仙友）：</label>
                      <select
                        id="tin-staff-target"
                        value={selectedTarget}
                        onChange={e => setSelectedTarget(e.target.value)}
                      >
                        <option value="">点击选择待查验仙友</option>
                        {players
                          .filter(p => p.id !== userId && !self.merlinCandidates.includes(p.id))
                          .map(p => (
                            <option key={p.id} value={p.id}>
                              {String(p.seat).padStart(2, '0')}号 · {p.nickname}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="treasure-confirm-btn"
                        disabled={!selectedTarget || selectedTarget === userId || self.merlinCandidates.includes(selectedTarget) || !players.some(p=>p.id===selectedTarget) || disabled}
                        onClick={() => {
                          if (selectedTarget) {
                            handleSend({
                              type: 'useTreasure',
                              payload: { action: 'tinStaff', targetId: selectedTarget },
                            });
                          }
                        }}
                      >
                        📿 祭出九环锡杖 · 私密查验
                      </button>
                    </div>
                  ) : (
                    <div className="treasure-status-idle">
                      <p>
                        {tinStaff?.used
                          ? '✅ 九环锡杖本局已显灵使用完毕。'
                          : '⏳ 佛光蕴蓄中：需待第 2 轮任务结算完成后解锁。'}
                      </p>
                    </div>
                  )}

                  {/* Loyal Guardian revealed seal to Percival */}
                  {jinguAllyId && (
                    <div className="treasure-result-box seal-alliance-box">
                      <div className="result-label">👑【紧箍佛印 · 同修来投】</div>
                      <div className="result-content">
                        <strong>{nameOf(jinguAllyId)}</strong> 悄然捏动紧箍佛印向你自证！
                        <br />
                        <span className="text-blue">此仙友确系忠良取经护法同修，绝非妖魔！可全力倚重！</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Guinevere: Bamboo Lots (v7) or Guanyin Mirror (legacy) */}
              {self.role === 'guinevere' && (
                <div className="treasure-card guanyin-card">
                  {bambooLots ? (
                    <>
                      <div className="treasure-card-header">
                        <span className="treasure-badge">🎋 慈航圣物</span>
                        <h3>慈航引渡 · 紫竹灵签</h3>
                      </div>
                      <p className="treasure-desc">
                        观世音菩萨坐镇普陀紫竹林，以灵签拨转天机因果。第 2 轮起，在队长发起表决前摇动灵签，随机钦点一位尚未担任过队长的仙友接替出任车队队长（若全员均已担任过，则从除当前队长外的其他仙友中随机抽取）。
                        <br />
                        <small className="hint">
                          ※ 整局限用 1 次。不改动任务出牌，不泄露任何阵营视野，用于打破红方卡车顺位。
                        </small>
                      </p>

                      {bambooLots.used ? (
                        <div className="treasure-status-idle">
                          <p>
                            {bambooLots.swappedLeaderId
                              ? `✨ 【紫竹灵签】已发动！天机移位，已将队长令移交至【${nameOf(bambooLots.swappedLeaderId)}】。`
                              : '✅ 紫竹灵签本局已使用完毕。'}
                          </p>
                        </div>
                      ) : bambooLots.available ? (
                        <div className="treasure-action-box">
                          <p className="alert-text">
                            当前正值第 {game?.mission} 轮组队！当前领队为【{players.find(p => p.id === game?.captainId)?.nickname ?? '领队'}】。你可在其发起表决前摇动灵签随机更换队长：
                          </p>
                          <button
                            type="button"
                            className="treasure-confirm-btn"
                            disabled={disabled}
                            onClick={() => {
                              handleSend({
                                type: 'useTreasure',
                                payload: { action: 'bambooLots' },
                              });
                            }}
                          >
                            🎋 摇动紫竹灵签 · 随机更替队长
                          </button>
                        </div>
                      ) : (
                        <div className="treasure-status-idle">
                          <p>
                            {(game?.mission ?? 1) < 2
                              ? '⏳ 灵签蕴蓄中：第 1 轮任务结束后，在后续轮次队长发起表决前可用。'
                              : '⏳ 灵签蓄势中：需等待本轮队长选人论道期间（发起表决前）方可使用。'}
                          </p>
                        </div>
                      )}
                    </>
                  ) : savingHair ? (
                    <>
                      <div className="treasure-card-header">
                        <span className="treasure-badge">🪶 慈航圣物</span>
                        <h3>救苦救难 · 救命毫毛</h3>
                      </div>
                      <p className="treasure-desc">
                        南海观世音菩萨所赐三根救命毫毛。在发车后的执行任务阶段祭起毫毛庇护该车：
                        若该车最终仅出现 1 张失败牌，毫毛当场将其抵消，该轮任务判定为成功！
                        （若出现 2 张及以上失败牌，则毫毛失效，任务依然失败）。
                        <br />
                        <small className="hint">
                          ※ 毫毛整局限用 1 次。不公开查验阵营，全凭慈航佛光护持车队。
                        </small>
                      </p>

                      {savingHair.used ? (
                        <div className="treasure-status-idle">
                          <p>
                            {savingHair.armed
                              ? '✨ 【救命毫毛】已在此轮车队祭起！若本轮仅有 1 张失败牌，将被毫毛化险为夷。'
                              : '✅ 救命毫毛本局已使用完毕。'}
                          </p>
                        </div>
                      ) : savingHair.available ? (
                        <div className="treasure-action-box">
                          <p className="alert-text">第 {game?.mission} 轮出征队伍已出发！你可在本轮任务结算前祭起毫毛护持车队：</p>
                          <button
                            type="button"
                            className="treasure-confirm-btn"
                            disabled={disabled}
                            onClick={() => {
                              handleSend({
                                type: 'useTreasure',
                                payload: { action: 'savingHair' },
                              });
                            }}
                          >
                            🪶 祭起救命毫毛 · 庇护本轮出征车队
                          </button>
                        </div>
                      ) : (
                        <div className="treasure-status-idle">
                          <p>⏳ 毫毛蓄势中：待任意一轮队伍发车（进入执行任务阶段）后，可在此点击祭起。</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="treasure-card-header">
                        <span className="treasure-badge">🪞 慈航圣物</span>
                        <h3>救苦救难 · 慈航照妖镜</h3>
                      </div>
                      <p className="treasure-desc">
                        观世音菩萨灵觉神镜。发车表决通过后开启 5 秒专属决断期，可私密照耀车队中 1 位队员的心性纯浊。
                        <br />
                        <small className="hint">
                          ※ 纯属观音私密心证，绝不公开，不干涉或改动出牌结果。
                        </small>
                      </p>

                      {guanyinMirror?.result ? (
                        <div className="treasure-result-box">
                          <div className="result-label">【照妖镜显圣】</div>
                          <div className="result-content">
                            车队队员：<strong>{nameOf(guanyinMirror.result.targetId)}</strong>
                            <br />
                            心性照映：
                            <strong className={guanyinMirror.result.alignment === 'pure' ? 'text-blue' : 'text-red'}>
                              {guanyinMirror.result.alignment === 'pure' ? '✨ 心性纯良（好人）' : '🔥 妖气内伏（恶妖）'}
                            </strong>
                          </div>
                        </div>
                      ) : guanyinMirror?.available ? (
                        <div className="treasure-action-box">
                          <label htmlFor="guanyin-mirror-target">请选择车队中欲辨察的队员：</label>
                          <select
                            id="guanyin-mirror-target"
                            value={selectedTarget}
                            onChange={e => setSelectedTarget(e.target.value)}
                          >
                            <option value="">点击选择车队队员</option>
                            {game?.rounds.at(-1)?.team.map(id => {
                              const p = players.find(x => x.id === id);
                              if (!p || p.id === userId) return null;
                              return (
                                <option key={id} value={id}>
                                  {String(p.seat).padStart(2, '0')}号 · {p.nickname}
                                </option>
                              );
                            })}
                          </select>
                          <button
                            type="button"
                            className="treasure-confirm-btn"
                            disabled={!selectedTarget || selectedTarget === userId || !game?.rounds.at(-1)?.team.includes(selectedTarget) || disabled}
                            onClick={() => {
                              if (selectedTarget) {
                                handleSend({
                                  type: 'useTreasure',
                                  payload: { action: 'guanyinMirror', targetId: selectedTarget },
                                });
                              }
                            }}
                          >
                            🪞 祭起照妖宝镜 · 辨察心性
                          </button>
                        </div>
                      ) : (
                        <div className="treasure-status-idle">
                          <p>
                            {guanyinMirror?.used
                              ? '✅ 慈航照妖镜本局已照耀完毕。'
                              : '⏳ 宝镜待机中：在任意一轮发车表决通过后，系统将自动开启 5 秒专属照耀窗口。'}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Mordred: Human Bag */}
              {self.role === 'mordred' && (
                <div className="treasure-card mordred-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">🎒 弥勒至宝</span>
                    <h3>小雷音寺 · 后天人种袋</h3>
                  </div>
                  <p className="treasure-desc">
                    黄眉老怪偷下的佛门乾坤法宝。在第 3 轮或第 4 轮队长开始提名前，可将 1 位仙友收入袋中：该仙友本轮禁止被选入车队出战！
                    <br />
                    <small className="hint">※ 当轮队长不可被禁，整局限用 1 次，用于打破好人抱团车。</small>
                  </p>

                  {humanBag?.used ? (
                    <div className="treasure-result-box">
                      <div className="result-label">【袋中乾坤】</div>
                      <div className="result-content">
                        已在本局祭出后天人种袋！
                        <br />
                        禁锢仙友：<strong>{nameOf(humanBag.targetId || '')}</strong>
                      </div>
                    </div>
                  ) : humanBag?.available ? (
                    <div className="treasure-action-box">
                      <label htmlFor="human-bag-target">请选择欲收入袋中禁选的仙友：</label>
                      <select
                        id="human-bag-target"
                        value={selectedTarget}
                        onChange={e => setSelectedTarget(e.target.value)}
                      >
                        <option value="">点击选择禁锢目标</option>
                        {players
                          .filter(p => p.id !== game?.captainId)
                          .map(p => (
                            <option key={p.id} value={p.id}>
                              {String(p.seat).padStart(2, '0')}号 · {p.nickname}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="treasure-confirm-btn"
                        disabled={!selectedTarget || selectedTarget === game?.captainId || !players.some(p=>p.id===selectedTarget) || disabled}
                        onClick={() => {
                          if (selectedTarget) {
                            handleSend({
                              type: 'useTreasure',
                              payload: { action: 'humanBag', targetId: selectedTarget },
                            });
                          }
                        }}
                      >
                        🎒 祭起后天人种袋 · 禁选上车
                      </button>
                    </div>
                  ) : (
                    <div className="treasure-status-idle">
                      <p>
                        ⏳ 人种袋待命：需在第 3 轮或第 4 轮队长提名阶段（提车前）使用。
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Loyal Guardian: Jingu Seal */}
              {self.role === 'loyal' && (
                <div className="treasure-card loyal-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">👑 护法信物</span>
                    <h3>取经护法 · 紧箍信物</h3>
                  </div>
                  <p className="treasure-desc">
                    任务失败两次后可用，所有护法每局共用一次。
                    <br />
                    <small className="hint">仅唐三藏会获知发动者的座次，发动者不会得知唐三藏是谁。</small>
                  </p>

                  {jinguSeal?.used ? (
                    <div className="treasure-result-box">
                      <div className="result-label">{sealReceipt.title}</div>
                      <div className="result-content">
                        {sealReceipt.body}
                        <br />
                        <span className="text-blue">{sealReceipt.hint}</span>
                      </div>
                    </div>
                  ) : jinguSeal?.available ? (
                    <div className="treasure-action-box">
                      <p className="alert-text">取经队伍濒临绝境！紧箍信物已发光激活：</p>
                      <button
                        type="button"
                        className="treasure-confirm-btn gold-btn"
                        disabled={disabled}
                        onClick={() => {
                          handleSend({
                            type: 'useTreasure',
                            payload: { action: 'jinguSeal' },
                          });
                        }}
                      >
                        👑 默念紧箍佛印 · 向圣僧明示真身
                      </button>
                    </div>
                  ) : (
                    <div className="treasure-status-idle">
                      <p>⏳ 信物沉寂中：需待取经队伍遭遇 2 次任务失败（绝境逆风）时方可激活。</p>
                    </div>
                  )}
                </div>
              )}

              {/* Oberon: Banana Fan */}
              {self.role === 'oberon' && (
                <div className="treasure-card oberon-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">🪭 平天神扇</span>
                    <h3>平天大圣 · 芭蕉神扇</h3>
                  </div>
                  <p className="treasure-desc">
                    太阴之精叶。发车表决通过后，牛魔王可祭起芭蕉神扇：吹飞车上 1 名指定队员，并从场下未上车的仙友中随机卷入 1 人替补进车执行任务！
                    <br />
                    <small className="hint">
                      ※ 铁律锁：芭蕉扇吹散绝不计入 5 次流局上限，被换入的仙友直接随车做任务。
                    </small>
                  </p>

                  {bananaFan?.used ? (
                    <div className="treasure-result-box">
                      <div className="result-label">【芭蕉扇已出】</div>
                      <div className="result-content">
                        神扇妖风已在先前轮次席卷车队替补出征，本局法宝已消耗完毕。
                      </div>
                    </div>
                  ) : (
                    <div className="treasure-fan-toggle-box">
                      {(() => {
                        const currentTeam = game ? getLiveMissionTeam(game) : [];
                        const hasTeam = currentTeam.length > 0;
                        const currentTargetId = [selectedFanTarget, bananaFan?.targetId, currentTeam[0]].find(id => !!id && currentTeam.includes(id)) ?? '';
                        const targetPlayer = players.find(p => p.id === currentTargetId);
                        const targetName = targetPlayer ? `${String(targetPlayer.seat).padStart(2, '0')}号 · ${targetPlayer.nickname}` : '';

                        return (
                          <>
                            {hasTeam && (
                              <div className="treasure-action-box" style={{ marginBottom: 12 }}>
                                <label htmlFor="banana-fan-target">选择欲吹飞的车队成员：</label>
                                <select
                                  id="banana-fan-target"
                                  value={currentTargetId}
                                  onChange={e => setSelectedFanTarget(e.target.value)}
                                  disabled={disabled || bananaFan?.armed}
                                >
                                  {currentTeam.map(id => {
                                    const p = players.find(x => x.id === id);
                                    return (
                                      <option key={id} value={id}>
                                        {p ? `${String(p.seat).padStart(2, '0')}号 · ${p.nickname}` : id}
                                      </option>
                                    );
                                  })}
                                </select>
                              </div>
                            )}
                            <div className="fan-status-indicator">
                              当前预设状态：
                              <strong className={bananaFan?.armed ? 'text-red font-bold' : 'text-blue'}>
                                {bananaFan?.armed
                                  ? `🌪️ 聚风待发（通过时吹飞${targetName ? `【${targetName}】` : '目标'}并随机替补）`
                                  : '🍃 平息放行（按兵不动）'}
                              </strong>
                            </div>
                            <button
                              type="button"
                              className={`treasure-confirm-btn ${bananaFan?.armed ? 'cancel-fan-btn' : 'arm-fan-btn'}`}
                              disabled={disabled || !bananaFan?.available || (!bananaFan?.armed && (!hasTeam || !currentTargetId))}
                              onClick={() => {
                                handleSend({
                                  type: 'useTreasure',
                                  payload: {
                                    action: 'bananaFan',
                                    armed: !bananaFan?.armed,
                                    ...(currentTargetId ? { targetId: currentTargetId } : {}),
                                  },
                                });
                              }}
                            >
                              {bananaFan?.armed ? '🍃 取消聚风（改为平息放行）' : (!hasTeam ? '⏳ 等待队长提名车队' : '🌪️ 聚风待发（预设吹飞并随机换人）')}
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Merlin: Hidden Wisdom */}
              {self.role === 'merlin' && (
                <div className="treasure-card merlin-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">🧘 大隐于市</span>
                    <h3>齐天大圣 · 潜龙勿用</h3>
                  </div>
                  <p className="treasure-desc">
                    圣婴大王红孩儿在暗中手执火尖枪，时刻窥伺真大圣踪迹。
                    <br />
                    大圣不持任何法宝、不起任何特殊波澜，以纯粹的大智慧在暗中引导唐三藏，深藏功名方为渡劫正道！
                  </p>
                </div>
              )}

              {/* Morgana: Shadow Twin */}
              {self.role === 'morgana' && (
                <div className="treasure-card morgana-card">
                  <div className="treasure-card-header">
                    <span className="treasure-badge">🎭 混世魔王</span>
                    <h3>假美猴王 · 随心机变</h3>
                  </div>
                  <p className="treasure-desc">
                    六耳猕猴精通变化，瞒天过海。已与妖魔同伙相认，且在唐三藏眼中与真大圣无异，静待时机乱真取胜。
                  </p>
                </div>
              )}

              {/* Female Demon: Minion */}
              {self.role === 'minion' && (
                <HeartBellControls bell={self.treasures?.heartBell} players={players} disabled={disabled || !send} send={handleSend} />
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
