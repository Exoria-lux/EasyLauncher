'use strict';
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (!process.env.FFDEC_HOME) throw new Error('Set FFDEC_HOME to the FFDec directory containing ffdec.jar');
const ffdec = path.join(process.env.FFDEC_HOME, 'ffdec.jar');
if (!fs.existsSync(ffdec)) throw new Error('FFDec compiler not found: ' + ffdec);
const source = path.join(__dirname, 'EasyChatCollapse.as');
const output = path.join(__dirname, '../../app/src/main/chat-collapse-bridge.json');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-chat-collapse-'));
try {
  const abc = path.join(work, 'chat-collapse.abc');
  const env = { ...process.env, APPDATA: work, LOCALAPPDATA: work };
  execFileSync('javac', ['-cp', ffdec, '-d', work, path.join(__dirname, 'CompileBridge.java')], { env, stdio: 'inherit' });
  execFileSync('java', ['-Duser.home=' + work, '-cp', work + path.delimiter + ffdec,
    'CompileBridge', source, abc], { env, stdio: 'inherit' });
  const payload = {
    source: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex'),
    abc: fs.readFileSync(abc).toString('base64'),
  };
  const temporary = output + '.' + process.pid + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(payload, null, 2) + '\r\n', { flag: 'wx' });
    fs.renameSync(temporary, output);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
