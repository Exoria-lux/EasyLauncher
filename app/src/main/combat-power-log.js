'use strict';
const fs = require('fs');
const path = require('path');
const { atomicWrite } = require('./settings');
const { gameLocation, normalizeUin } = require('./credentials');

const timestamp = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const integer = value => Number.isSafeInteger(value);
const signed = value => (value > 0 ? '+' + value : String(value));

// One running total per character: the current combat power is polled by the Flash
// bridge, so nothing here depends on the game's own (limited) record list.
function createCombatPowerLog(root, log) {
  const directory = path.join(root, '战力增幅');
  const days = new Map();
  const lastPower = new Map();
  const stateFile = key => path.join(directory, key + '.json');
  const logFile = key => path.join(directory, key + '.log');
  const dayDate = day => new Date(day * 86400000).toISOString().slice(0, 10);

  function storedDay(key) {
    if (days.has(key)) return days.get(key);
    let state = null;
    try { state = JSON.parse(fs.readFileSync(stateFile(key), 'utf8')); } catch (_) {}
    const day = state && integer(state.day) && state.day > 0 ? state.day : 0;
    days.set(key, day);
    return day;
  }

  return {
    // Every login starts from zero; a new game day replaces the previous day's file
    // when the first change arrives.
    record(key, event) {
      if (!event || !integer(event.day) || event.day <= 0 || !integer(event.power) || event.power <= 0 ||
          !integer(event.total) || !integer(event.delta) || typeof event.time !== 'string') return;
      const date = dayDate(event.day);
      try { fs.mkdirSync(directory, { recursive: true }); } catch (_) {}
      const stored = storedDay(key);
      if (stored > event.day) return;
      if (stored === event.day && lastPower.get(key) === event.power) return;
      if (stored !== event.day) {
        try {
          fs.writeFileSync(logFile(key), `# ${date} 战力增幅记录（每日 05:00 换日，重新登录或刷新游戏会重置本次累计）\n`, 'utf8');
        } catch (_) { log('战力增幅：写入记录失败'); return; }
        days.set(key, event.day);
        lastPower.delete(key);
      }
      try {
        fs.appendFileSync(logFile(key),
          `${timestamp.format(new Date())}\t${signed(event.delta)}\t战力 ${event.power}\t本次 ${signed(event.total)}\n`, 'utf8');
        lastPower.set(key, event.power);
        atomicWrite(stateFile(key), JSON.stringify({ day: event.day, date, total: event.total }));
      } catch (_) { log('战力增幅：写入记录失败'); }
    }
  };
}

function characterKey(uin, url) {
  const qq = normalizeUin(uin);
  const zone = gameLocation(url)?.zone;
  return qq && zone ? `${qq}-${zone}区` : '';
}

module.exports = { createCombatPowerLog, characterKey };
