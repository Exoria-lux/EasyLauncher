'use strict';
// Offline trace validator. No client input, network, timers or game operations.
function traceActivity({kind, role, day, remaining, autoBattle}, events) {
  if (!['beast','fox'].includes(kind) || !role || !day) throw Error('需要活动、角色和日期');
  if (kind === 'beast' && ![0,1,2].includes(remaining)) throw Error('请核对游戏内剩余攻击次数');
  const path = [];
  let phase = kind === 'beast' && remaining === 0 ? 'done' : 'entry';
  let previous = -1, battleAt, rewards = 0;
  const battles = new Set();
  const result = reason => ({phase, rewards, path, reason});
  for (const event of events) {
    if (phase === 'done') return result('活动已经结束');
    if (event.kind !== kind || event.role !== role || event.day !== day) return result('活动、角色或日期变化');
    if (!Number.isSafeInteger(event.ms) || event.ms < 0 || event.ms < previous) return result('时间顺序异常');
    previous = event.ms;
    const step = event.step;
    if (step === 'cancel') return result('用户停止');
    if (phase === 'entry' && step === 'entered') {
      phase = kind === 'fox' && autoBattle === true ? 'battle' : 'approach';
    } else if (phase === 'approach' && step === 'targetReached') {
      phase = 'battle';
    } else if (phase === 'battle' && step === 'battleStarted') {
      if (!event.id || battles.has(event.id)) return result('战斗标识缺失或重复');
      battles.add(event.id);
      battleAt = event.ms;
      phase = 'fighting';
    } else if (phase === 'fighting' && step === 'retreated') {
      if (event.ms - battleAt < 3000) return result('战斗未满 3 秒');
      phase = 'settlement';
    } else if (['fighting','settlement'].includes(phase) && step === 'rewardShown') {
      phase = 'reward';
    } else if (phase === 'reward' && step === 'rewardConfirmed') {
      rewards++;
      phase = kind === 'beast' ? 'checkRemaining' : 'exit';
    } else if (phase === 'checkRemaining' && step === 'mapReady') {
      if (event.remaining !== remaining - 1) return result('剩余次数与结算不一致');
      remaining = event.remaining;
      phase = remaining ? 'approach' : 'exit';
    } else if (phase === 'exit' && step === 'left') {
      phase = 'done';
    } else return result('出现未预期的活动状态');
    path.push(step);
  }
  return result(phase === 'done' ? null : '流程尚未结束');
}
module.exports = {traceActivity};
