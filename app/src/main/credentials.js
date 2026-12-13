'use strict';
const IDENTITY = new Set(['uin', 'p_uin', 'pt2gguin', 'luin', 'ptui_loginuin', 'fake_id']);
const TICKET_NAMES = new Set([
  'skey', 'uin', 'p_uin', 'p_skey', 'pt2gguin', 'luin', 'ptui_loginuin', 'fake_id',
  'openid', 'access_token', 'openkey', 'pf', 'pfkey'
]);

function normalizeUin(value) {
  const raw = String(value === undefined ? '' : value).trim().replace(/^o/i, '');
  if (!/^\d+$/.test(raw)) return '';
  const qq = raw.replace(/^0+/, ''); return /^\d{5,12}$/.test(qq) ? qq : '';
}
function gameLocation(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'game.huoying.qq.com' || url.port || url.username || url.password || url.pathname !== '/main.html') return null;
    const zone = url.searchParams.get('sServerID') || url.searchParams.get('zone_id');
    return /^\d{1,8}$/.test(zone || '') ? { url, zone } : null;
  } catch (_) { return null; }
}
function isSelection(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'huoying.qq.com' && !u.port && !u.username && !u.password && /^\/(?:server\/website|webgame_login\/qqgame)\/(?:index\.s?html?)?$/.test(u.pathname); } catch (_) { return false; }
}
// Only this game's hall wrapper may host a selection page in a child frame.
function isQQGameHall(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname === 'minigame.qq.com' && !u.port && !u.username && !u.password && u.pathname === '/plat/social_hall/app_frame/' && u.searchParams.get('appid') === '10190'; } catch (_) { return false; }
}
// Keep only routing flags, never the navigation URL or other query parameters.
function loginRoute(source, connect) {
  if (source !== 'qqgame' && source !== 'website') return undefined;
  return connect === '0' || connect === '1' ? { source, connect } : { source };
}

function ticketCookie(cookie, qq) {
  if (!cookie || !TICKET_NAMES.has(cookie.name) || typeof cookie.value !== 'string' || !cookie.value || cookie.value.length > 8192) return false;
  if (typeof cookie.domain !== 'string' || /[\r\n]/.test(cookie.domain) || !/^\.?(?:[a-z0-9-]+\.)*qq\.com$/i.test(cookie.domain)) return false;
  return !IDENTITY.has(cookie.name) || normalizeUin(cookie.value) === qq;
}

// Chromium discards session cookies (skey, p_skey, uin, p_uin) on process exit.
// Capture only verified auth cookies for this QQ, preserving their original domains.
function captureSessionTicket(qq, cookies, now = Date.now() / 1000) {
  qq = normalizeUin(qq);
  if (!qq || !Array.isArray(cookies)) return null;
  const kept = cookies.filter(c => ticketCookie(c, qq) && (!Number.isFinite(c.expirationDate) || c.expirationDate > now));
  const skey = kept.find(c => c.name === 'skey' && /^\.?game\.huoying\.qq\.com$/i.test(c.domain)) ||
    kept.find(c => c.name === 'skey' && /^\.?(?:huoying\.)?qq\.com$/i.test(c.domain));
  const hasQc = kept.some(c => c.name === 'openid' && /^\.?(?:game\.)?huoying\.qq\.com$/i.test(c.domain)) &&
    kept.some(c => c.name === 'access_token' && /^\.?(?:game\.)?huoying\.qq\.com$/i.test(c.domain));
  if (!skey && !hasQc) return null;
  const serialized = kept
    .filter(c => !skey || c.name !== 'skey' || c.value === skey.value)
    .slice(0, 64)
    .map(c => {
      const item = {
        domain: c.domain,
        name: c.name,
        value: c.value,
        path: typeof c.path === 'string' && c.path.startsWith('/') ? c.path : '/',
        secure: !!c.secure,
        httpOnly: !!c.httpOnly,
        hostOnly: !!c.hostOnly
      };
      if (Number.isFinite(c.expirationDate) && c.expirationDate > 0) item.expirationDate = c.expirationDate;
      if (['unspecified', 'no_restriction', 'lax', 'strict'].includes(c.sameSite)) item.sameSite = c.sameSite;
      return item;
    });
  if (!serialized.length) return null;
  const ticket = { cookies: serialized };
  if (skey) {
    ticket.skey = skey.value;
    if (Number.isFinite(skey.expirationDate) && skey.expirationDate > 0) ticket.expiresAt = skey.expirationDate;
  }
  return ticket;
}

function validSessionTicket(ticket, qq) {
  qq = normalizeUin(qq);
  if (!qq || !ticket || typeof ticket !== 'object' || Array.isArray(ticket)) return undefined;
  if (!Array.isArray(ticket.cookies) || !ticket.cookies.length || ticket.cookies.length > 64) return undefined;
  if (ticket.skey !== undefined && (typeof ticket.skey !== 'string' || !ticket.skey || ticket.skey.length > 8192)) return undefined;
  if (ticket.expiresAt !== undefined && (!Number.isFinite(ticket.expiresAt) || ticket.expiresAt <= 0)) return undefined;
  return captureSessionTicket(qq, ticket.cookies, 0) ? ticket : undefined;
}

async function applySessionTicket(session, ticket, qq, now = Date.now() / 1000, shouldContinue = () => true) {
  qq = normalizeUin(qq);
  if (!session?.cookies?.set || !validSessionTicket(ticket, qq) || !shouldContinue()) return false;
  if (Number.isFinite(ticket.expiresAt) && ticket.expiresAt > 0 && ticket.expiresAt <= now) return false;
  const cookies = ticket.cookies
    .filter(c => ticketCookie(c, qq) && (!Number.isFinite(c.expirationDate) || c.expirationDate > now))
    .map(c => ({ ...c }));
  const skeyValue = typeof ticket.skey === 'string' && ticket.skey ? ticket.skey : '';
  const hasQc = cookies.some(c => c.name === 'openid' && /^\.?(?:game\.)?huoying\.qq\.com$/i.test(c.domain)) &&
    cookies.some(c => c.name === 'access_token' && /^\.?(?:game\.)?huoying\.qq\.com$/i.test(c.domain));
  if (!skeyValue && !hasQc) return false;
  const padded = qq.padStart(10, '0');
  if (skeyValue) {
    const defaults = [
      ['.huoying.qq.com', 'skey', skeyValue],
      ['.huoying.qq.com', 'uin', 'o0' + padded],
      ['.ptlogin2.qq.com', 'pt2gguin', 'o' + padded],
      ['.qq.com', 'uin', 'o0' + padded],
      ['.qq.com', 'p_uin', 'o' + padded],
      ['.qq.com', 'pt2gguin', 'o' + padded],
      ['.qq.com', 'skey', skeyValue]
    ];
    for (const [domain, name, value] of defaults) {
      if (!cookies.some(c => c.name === name && c.domain.replace(/^\./, '').toLowerCase() === domain.slice(1))) {
        cookies.push({ domain, name, value, path: '/', secure: false, httpOnly: false, hostOnly: false });
      }
    }
  } else if (hasQc && !cookies.some(c => IDENTITY.has(c.name) && /^\.?(?:game\.huoying\.|huoying\.)?qq\.com$/i.test(c.domain))) {
    cookies.push({ domain: '.qq.com', name: 'pt2gguin', value: 'o' + padded, path: '/', secure: false, httpOnly: false, hostOnly: false });
  }
  // If hall p_skey survived without p_uin/uin, restore only matching identity on the same hall domain.
  const hallPuin = cookies.find(c => c.name === 'p_uin' && /^\.?minigame\.qq\.com$/i.test(c.domain));
  if (cookies.some(c => c.name === 'p_skey' && /^\.?minigame\.qq\.com$/i.test(c.domain))) {
    const hallIdentity = hallPuin?.value || ('o' + padded);
    for (const [name, value] of [['p_uin', hallIdentity], ['uin', hallIdentity]]) {
      if (!cookies.some(c => c.name === name && /^\.?minigame\.qq\.com$/i.test(c.domain))) {
        cookies.push({ domain: '.minigame.qq.com', name, value, path: '/', secure: true, httpOnly: false, hostOnly: false });
      }
    }
  }
  let applied = false;
  for (const cookie of cookies) {
    if (!shouldContinue()) return false;
    if (skeyValue && cookie.name === 'skey' && cookie.value !== skeyValue) continue;
    const cookiePath = typeof cookie.path === 'string' && cookie.path.startsWith('/') ? cookie.path : '/';
    const host = cookie.domain.replace(/^\./, '');
    const url = new URL('https://' + host);
    url.pathname = cookiePath;
    const details = {
      url: url.href,
      name: cookie.name,
      value: cookie.value,
      path: cookiePath,
      secure: !!cookie.secure,
      httpOnly: !!cookie.httpOnly
    };
    if (!cookie.hostOnly && cookie.domain.startsWith('.')) details.domain = cookie.domain;
    if (Number.isFinite(cookie.expirationDate) && cookie.expirationDate > now) {
      details.expirationDate = cookie.expirationDate;
    }
    if (['unspecified', 'no_restriction', 'lax', 'strict'].includes(cookie.sameSite)) {
      details.sameSite = cookie.sameSite;
    }
    try {
      await session.cookies.set(details);
      if ((cookie.name === 'skey' || cookie.name === 'access_token') && /^(?:game\.)?huoying\.qq\.com$/i.test(host)) {
        applied = true;
      }
    } catch (_) { /* Other domains may still accept their cookies. */ }
  }
  return applied;
}

module.exports = {
  IDENTITY,
  TICKET_NAMES,
  loginRoute,
  normalizeUin,
  gameLocation,
  isSelection,
  isQQGameHall,
  captureSessionTicket,
  validSessionTicket,
  applySessionTicket
};
