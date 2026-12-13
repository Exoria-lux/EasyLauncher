'use strict';
const {createHash}=require('crypto');

// EasyLauncher's own 1.4.1 EasyTeamDungeon.run, not a game resource.
// Only this exact launcher bridge has the pool indices and offsets below.
const base='5d6c8cb2ba907d9ea7c0804c8fe5dc55d0a4577643398000f1f07b61671274f1';
function fixedRoundBridge(original){
 if(createHash('sha256').update(original).digest('hex')!==base)return original;
 const abc=Buffer.from(original);
 // Append "rounds" and a Multiname in the same namespace set as config.formation.
 // Existing string and multiname indices stay unchanged.
 const name=Buffer.from('\x06rounds');
 const property=Buffer.from([0x09,0xf3,0x02,0x02]); // Multiname(string 371, set 2)
 function incrementU30(at,delta){
  const n=(abc[at]&127)+(abc[at+1]<<7)+delta;
  abc[at]=128|(n&127);
  abc[at+1]=n>>7;
 }
 incrementU30(12,1);
 incrementU30(5804,1);

 // At enter, after checking team leadership, selected dungeon and model:
 // if (config.rounds > 0) goto entered; otherwise run the original quota check.
 // TeamDungeon.options validates 0..10 before start. The abundance path
 // branches around this entire block. Stack depth never exceeds two here.
 const guard=Buffer.from([
  0x60,10,             // getlex config
  0x66,0xd1,0x01,      // getproperty rounds (#209)
  0x24,0,              // pushbyte 0
  0x17,72,0,0          // ifgt, over the 72-byte ordinary/friendship check
 ]);
 incrementU30(11204,guard.length); // run.code_length
 // The two forward jumps crossing this insertion are the non-enter and
 // abundance branches. The branch to the quota check now lands on guard.
 for(const at of [12924,13070]){
  abc.writeIntLE(abc.readIntLE(at+1,3)+guard.length,at+1,3);
 }
 incrementU30(13399,guard.length); // exception.to
 incrementU30(13401,guard.length); // exception.target
 return Buffer.concat([abc.subarray(0,5770),name,abc.subarray(5770,6551),property,
  abc.subarray(6551,13106),guard,abc.subarray(13106)]);
}
module.exports={fixedRoundBridge};
