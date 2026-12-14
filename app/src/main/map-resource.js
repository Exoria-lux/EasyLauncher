'use strict';
const fs = require('fs');
const path = require('path');

// 辉夜版地图美化：复用 visibility-resource 的 CDP Fetch Response 拦截通道，
// 在 Response 阶段把地图图片响应体替换为本地图。URL 不变 → 无混合内容 → 不黑屏。
// 本模块只负责：识别地图 URL、扫描本地素材、返回替换图；不自行调用 Fetch.enable。

// 与 visibility-resource 共用一次 Fetch.enable 的 URL patterns（国服 + 外服）。
// 写法与现有 swf pattern 一致：*:// 兼容 http/https，末尾 * 允许 ?v=xxx 版本参数。
const MAP_PATTERNS = [
  '*://res.huoying.qq.com/*/assets/battle/scene/*.jpg*',
  '*://res.huoying.qq.com/*/assets/battle/enchantment/*.jpg*',
  '*://res.huoying.qq.com/*/assets/battle/mapenchant/*.jpg*',
  '*://*.oasgames.com/*/assets/battle/scene/*.jpg*',
  '*://*.oasgames.com/*/assets/battle/enchantment/*.jpg*',
  '*://*.oasgames.com/*/assets/battle/mapenchant/*.jpg*',
  '*://res.huoying.qq.com/*/assets/scene/map/*/sceneMap.jpg*',
  '*://res.huoying.qq.com/*/assets/scene/map/*/sceneMap.png*',
  '*://*.oasgames.com/*/assets/scene/map/*/sceneMap.jpg*',
  '*://*.oasgames.com/*/assets/scene/map/*/sceneMap.png*',
];

const IMG_EXT_RE = /\.(jpg|jpeg|png)$/i;

// 每个池：{ files:[路径], byId:Map<文件名去扩展名, 路径> }
const pools = {
  battle: { files: [], byId: new Map() },
  enchantment: { files: [], byId: new Map() },
  scene: { files: [], byId: new Map() },
  all: { files: [], byId: new Map() }, // 公共池：分类池为空时回退，对齐辉夜「全地图随机」
};
let scanned = false;
let logger = null;
const seen = new Set(); // 日志去重，避免刷屏

function logOnce(key, msg) {
  if (seen.has(key)) return;
  seen.add(key);
  if (logger) logger(msg);
}

// 用 pathname 匹配，自动忽略 ?v=xxx 等查询参数（与现有 swf 资源判断一致）。
// 返回 { category, id }：category 为 battle/enchantment/scene，id 为资源标识。
function mapInfo(url) {
  try {
    const p = new URL(url).pathname;
    let m;
    if ((m = p.match(/\/assets\/battle\/scene\/([^/]+)\.(?:jpg|png)$/i))) return { category: 'battle', id: m[1] };
    if ((m = p.match(/\/assets\/battle\/(?:enchantment|mapenchant)\/([^/]+)\.(?:jpg|png)$/i))) return { category: 'enchantment', id: m[1] };
    if ((m = p.match(/\/assets\/scene\/map\/([^/]+)\/sceneMap\.(?:jpg|png)$/i))) return { category: 'scene', id: m[1] };
  } catch (_) {}
  return null;
}

function isMapResource(url) {
  return !!mapInfo(url);
}

// 扫描多个目录并合并：按文件名去重，排在后面的目录（用户）覆盖前面的（默认）。
function scanPools(dirs) {
  const byName = new Map(); // 文件名 → 路径；后扫的目录覆盖先扫的
  for (const dir of dirs) {
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile() || !IMG_EXT_RE.test(entry.name)) continue;
        byName.set(entry.name, path.join(dir, entry.name));
      }
    } catch (_) { /* 目录不存在或无权限 → 跳过 */ }
  }
  const files = [...byName.values()];
  const byId = new Map();
  for (const f of files) {
    const id = path.basename(f, path.extname(f));
    if (!byId.has(id)) byId.set(id, f); // 先入（用户目录）优先
  }
  return { files, byId };
}

// app 启动时调用一次：baseDir 为程序目录（win-unpacked 根，与 data 同级）。
// 扫描两个位置：build 自带默认（resources/map-resources）+ 用户自定义（根 map-resources，优先）。
function initialize(baseDir, log) {
  logger = log || null;
  const userDir = path.join(baseDir, 'map-resources');
  const defaultDir = path.join(baseDir, 'resources', 'map-resources');
  // 默认在前，用户在后 → 用户同名覆盖默认
  const dirsFor = (cat) => [path.join(defaultDir, cat), path.join(userDir, cat)];
  pools.battle = scanPools(dirsFor('battle'));
  pools.enchantment = scanPools(dirsFor('enchantment'));
  pools.scene = scanPools(dirsFor('scene'));
  pools.all = scanPools(dirsFor('all'));
  scanned = true;
  return {
    battle: pools.battle.files.length,
    enchantment: pools.enchantment.files.length,
    scene: pools.scene.files.length,
    all: pools.all.files.length,
    userDir,
    defaultDir,
  };
}

// 稳定哈希：同一 URL 始终映射到同一张图，避免同一场景反复换图造成闪烁。
function stableIndex(str, mod) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h % mod;
}

function readFile(file) {
  try {
    const buf = fs.readFileSync(file);
    return buf && buf.length ? buf : null;
  } catch (_) { return null; }
}

// 供 visibility-resource.patchResource 调用：
//   开关关闭 / 无素材 → 返回 null（放行原图）
//   命中 → 返回本地图 Buffer
// 优先级：精确匹配（{分类池}/{id}.jpg）→ 分类池随机 → 公共池(all)随机
function patchMapImage(bytes, url, enabled) {
  if (!enabled || !enabled('mapBeauty')) return null;
  if (!scanned) return null;
  const info = mapInfo(url);
  if (!info) return null;
  let pathname = url;
  try { pathname = new URL(url).pathname; } catch (_) {}

  // 1. 精确匹配：分类池里名为 {id} 的文件
  const exact = pools[info.category]?.byId.get(info.id);
  if (exact) {
    const buf = readFile(exact);
    if (buf) {
      logOnce('exact:' + pathname, '地图美化：精确替换 ' + pathname + ' → ' + path.basename(exact));
      return buf;
    }
  }

  // 2. 分类池随机
  const catFiles = pools[info.category]?.files;
  if (catFiles && catFiles.length) {
    const file = catFiles[stableIndex(url, catFiles.length)];
    const buf = readFile(file);
    if (buf) {
      logOnce('cat:' + info.category + ':' + pathname, '地图美化：已替换 ' + pathname + ' → ' + path.basename(file) + '（' + info.category + '）');
      return buf;
    }
  }

  // 3. 公共池随机（all）
  if (pools.all.files.length) {
    const file = pools.all.files[stableIndex(url, pools.all.files.length)];
    const buf = readFile(file);
    if (buf) {
      logOnce('all:' + pathname, '地图美化：已替换 ' + pathname + ' → ' + path.basename(file) + '（公共池）');
      return buf;
    }
  }

  logOnce('empty:' + info.category, '地图美化：' + info.category + ' 无可用素材（公共池也为空），保留原图 ' + pathname);
  return null;
}

module.exports = { MAP_PATTERNS, isMapResource, patchMapImage, initialize };
