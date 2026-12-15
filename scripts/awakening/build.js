'use strict';
// Build both ninja bridges with the Flex SDK 4.6 lib directory.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
if (!process.argv[2]) throw new Error('请提供 Flex SDK 4.6 的 lib 目录');
const lib = path.resolve(process.argv[2]);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easy-ninja-'));
try {
  const outputs = [
    ['EasyAwaken', 'awaken', '.'],
    ['EasyBreakAttrs', 'break-attrs', '../break-attrs']
  ].map(([name, key, dir]) => {
    fs.copyFileSync(path.join(__dirname, dir, name + '.as'), path.join(tmp, name + '.as'));
    execFileSync('java', ['-jar', path.join(lib, 'asc.jar'), '-AS3',
      '-import', path.join(lib, 'aot/lib/builtin.abc'), '-import', path.join(__dirname, 'Flash.as'),
      name + '.as'], {cwd: tmp, stdio: 'inherit'});
    const abc = fs.readFileSync(path.join(tmp, name + '.abc'));
    if (!abc.length) throw new Error(name + ' 编译结果为空');
    return [key, JSON.stringify(abc.toString('base64')) + '\n'];
  });
  for (const [key, data] of outputs) {
    fs.writeFileSync(path.join(__dirname, '../../app/src/main', key + '-bridge.json'), data);
  }
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}
