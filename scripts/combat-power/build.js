'use strict';
// Rebuilds app/src/main/combat-power-bridge.json from EasyCombatPower.as.
// Needs a JDK and a JPEXS FFDec directory: pass it as the first argument or set
// FFDEC_HOME. The compiled ABC is committed as base64, so running the launcher
// and packaging never need Java.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '../..');
const tool = path.resolve(process.argv[2] || process.env.FFDEC_HOME || path.join(root, '../.tools/ffdec'));
const jar = path.join(tool, 'ffdec.jar');
if (!fs.existsSync(jar)) throw new Error('Set FFDEC_HOME to a JPEXS FFDec directory.');
const work = path.join(root, '.cache/combat-power-compiler');
const appdata = path.join(work, 'roaming');
const local = path.join(work, 'local');
fs.mkdirSync(appdata, { recursive: true });
fs.mkdirSync(local, { recursive: true });
const env = { ...process.env, APPDATA: appdata, LOCALAPPDATA: local };
const command = name => process.env.JAVA_HOME
  ? path.join(process.env.JAVA_HOME, 'bin', name + (process.platform === 'win32' ? '.exe' : ''))
  : name;

execFileSync(command('javac'), ['-cp', jar, '-d', work, path.join(__dirname, 'CompileBridge.java')], { env, stdio: 'inherit' });
const source = path.join(__dirname, 'EasyCombatPower.as');
const abc = path.join(work, 'combat-power.abc');
fs.rmSync(abc, { force: true });
execFileSync(command('java'), ['-Djava.awt.headless=true', '-Duser.home=' + work, '-cp', work + path.delimiter + jar,
  'CompileBridge', source, abc], { env, stdio: 'inherit' });
const digest = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
fs.writeFileSync(path.join(root, 'app/src/main/combat-power-bridge.json'),
  JSON.stringify({ source: digest, abc: fs.readFileSync(abc).toString('base64') }, null, 2) + '\n');
console.log('已写入 app/src/main/combat-power-bridge.json');
