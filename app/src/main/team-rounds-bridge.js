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
 // The original listener already filters for an owned team battle and
 // checks END for losses. Snapshot that event's outcome on the per-run
 // config, clearing it on enter and on every PREWAR_START/START.
 const reset=Buffer.from([0x60,10,0x27,0x61,0xbe,1]); // config.isWin=false
 const outcome=Buffer.from([0x60,10,0x60,8,0x66,0xbe,1,0x61,0xbe,1]);
 const fields=Buffer.from([
  0x2c,0xcd,2,0x60,10,0x66,0xbe,1,0x76, // isWin: Boolean(config.isWin)
  0x2c,15,0x60,13,                      // battleOwned
  0x2c,0x86,2,0x65,1,0x6c,5,0x66,0x93,1, // self.isBattling
  0x2c,0x87,2,0x65,1,0x6c,5,0x66,0x94,1, // self.isInDungeon
  0x2c,0xbf,2,0x65,1,0x6c,4,0x66,0xba,1  // app.isFightLock
 ]);
 function extendJump(at,n){
  abc.writeIntLE(abc.readIntLE(at+1,3)+n,at+1,3);
 }
 incrementU30(11023,reset.length+outcome.length); // battle listener
 extendJump(11082,reset.length);
 extendJump(11151,outcome.length);
 abc[11200]+=10; // max stack: five extra key/value pairs
 abc[12331]+=5;  // team state object size
 extendJump(11885,fields.length); // not state
 const added=fields.length+guard.length+reset.length;
 incrementU30(11204,added);
 extendJump(12924,guard.length+reset.length); // not enter
 extendJump(13070,guard.length); // abundance jumps to entered=true
 incrementU30(13399,added); // exception.to
 incrementU30(13401,added); // exception.target
 return Buffer.concat([abc.subarray(0,5770),name,abc.subarray(5770,6551),property,
  abc.subarray(6551,11086),reset,abc.subarray(11086,11156),outcome,
  abc.subarray(11156,12330),fields,abc.subarray(12330,13106),guard,
  abc.subarray(13106,13183),reset,abc.subarray(13183)]);
}
module.exports={fixedRoundBridge};
