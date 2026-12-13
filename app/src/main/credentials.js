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

function domainOf(cookie) {
  return cookie.domain.replace(/^\./, '').toLowerCase();
}

function gameDomain(domain) {
  return domain === 'game.huoying.qq.com' || domain === 'huoying.qq.com';
}

// Group before filtering identities: removing just the other account's ID
// would leave its authentication cookies in the confirmed role's profile.
function captureSessionTicket(qq, cookies, now = Date.now() / 1000) {
  qq = normalizeUin(qq);
  if (!qq || !Array.isArray(cookies)) return null;
  const conflicts = new Set(), verified = new Set(), pUin = new Set();
  const openIds = new Set(), tokens = new Set();
  const candidates = cookies.filter(c => {
    if (!c || !TICKET_NAMES.has(c.name) || typeof c.domain !== 'string' ||
        !/^\.?(?:(?:game\.)?huoying\.|minigame\.|ptlogin2\.)?qq\.com$/i.test(c.domain)) return false;
    const domain = domainOf(c);
    if (IDENTITY.has(c.name)) {
      const owner = normalizeUin(c.value);
      if (owner && owner !== qq) conflicts.add(domain);
      if (owner !== qq) return false;
    }
    if (typeof c.value !== 'string' || !c.value || c.value.length > 8192) return false;
    if (c.expirationDate !== undefined && (!Number.isFinite(c.expirationDate) || c.expirationDate <= now)) return false;
    if (IDENTITY.has(c.name)) verified.add(domain);
    if (c.name === 'p_uin') pUin.add(domain);
    if (c.name === 'openid') openIds.add(domain);
    if (c.name === 'access_token') tokens.add(domain);
    return true;
  });
  const kept = candidates.filter(c => {
    const domain = domainOf(c);
    if (conflicts.has(domain)) return false;
    if (c.name === 'openid' || c.name === 'access_token') {
      return gameDomain(domain) && openIds.has(domain) && tokens.has(domain);
    }
    // Older versions may have removed a foreign p_uin but retained its p_skey.
    if (c.name === 'p_skey') return pUin.has(domain);
    if (c.name === 'skey') return gameDomain(domain) || (domain === 'qq.com' && verified.has(domain));
    return gameDomain(domain) || verified.has(domain);
  });
  if (kept.length > 64) return null;
  const skey = kept.find(c => c.name === 'skey' && domainOf(c) === 'game.huoying.qq.com') ||
    kept.find(c => c.name === 'skey');
  if (!skey && !kept.some(c => c.name === 'openid')) return null;
  const serialized = kept
    .filter(c => !skey || c.name !== 'skey' || c.value === skey.value)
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

function validSessionTicket(ticket, qq, now = Date.now() / 1000) {
  qq = normalizeUin(qq);
  if (!qq || !ticket || typeof ticket !== 'object' || Array.isArray(ticket)) return undefined;
  if (!Array.isArray(ticket.cookies) || !ticket.cookies.length || ticket.cookies.length > 64) return undefined;
  if (ticket.skey !== undefined && (typeof ticket.skey !== 'string' || !ticket.skey || ticket.skey.length > 8192)) return undefined;
  if (ticket.expiresAt !== undefined && (!Number.isFinite(ticket.expiresAt) || ticket.expiresAt <= 0)) return undefined;
  // Legacy expiresAt applies to skey alone. Rebuild the allowlisted ticket
  // on disk load as well as immediately before use, not just at capture.
  const cookies = ticket.cookies.filter(c => c?.name !== 'skey' ||
    ((!ticket.skey || c.value === ticket.skey) &&
     (c.expirationDate !== undefined || ticket.expiresAt === undefined || ticket.expiresAt > now)));
  const safe = captureSessionTicket(qq, cookies, now);
  if (safe?.skey && safe.expiresAt === undefined && ticket.expiresAt !== undefined) {
    safe.expiresAt = ticket.expiresAt;
  }
  return safe || undefined;
}

async function applySessionTicket(session, ticket, qq, now = Date.now() / 1000, shouldContinue = () => true) {
  if (!session?.cookies?.set || !shouldContinue()) return false;
  const safe = validSessionTicket(ticket, qq, now);
  if (!safe) return false;
  // Never synthesize additional domains or downgrade host-only, Secure or HttpOnly cookies.
  const applied = [];
  for (const cookie of safe.cookies) {
    if (!shouldContinue()) return false;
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
      applied.push(cookie);
    } catch (_) { /* Other domains may still accept their cookies. */ }
  }
  return shouldContinue() && !!captureSessionTicket(qq, applied, now);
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
