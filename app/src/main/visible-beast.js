'use strict';

// Sparse dark/light samples of the five-character activity label. Match
// only visible rows. Absence of a match says nothing about hidden rows.
const rows = [
  '-oXoo----oXX----ooX---ooooo---oXooo-',
  'ooXXo---oXoo---oXXoX-ooXXXo--ooXoXo-',
  'oooXX---oooX---oXXXooooXoXo--ooXXXX-',
  'ooooX--oXoXo--ooXXXoo-XXXXXXooooXXX-',
  'ooXXXXX-oooXXo--oXXo--oXooooo-oXooX-'
];
function visibleBeast({width,height,data}) {
  if (!width || !height || width*height>4200000 || data.length!==width*height*4) return false;
  for (const scale of [1,1.25,1.5,.8]) {
    const offsets=[];
    rows.forEach((row,y)=>[...row].forEach((c,x)=>{
      if(c!=='-') offsets.push([4*(Math.round(4*y*scale)*width+Math.round(3*x*scale)),c==='X']);
    }));
    const end=width-Math.ceil(108*scale), below=height-Math.ceil(17*scale);
    const black=4*Math.round(6*scale), white=4*Math.round(3*scale);
    for(let y=0;y<below;y++)for(let x=0;x<end;x++){
      const i=4*(y*width+x);
      if(data[i+black+1]>125||data[i+white+1]<175)continue;
      let misses=0;
      for(const [offset,dark] of offsets){
        const j=i+offset;
        if(dark ? Math.max(data[j],data[j+1],data[j+2])>125 :
          Math.min(data[j],data[j+1],data[j+2])<180)misses++;
        if(misses>12)break;
      }
      if(misses<=12)return true;
    }
  }
  return false;
}
async function scanBeast(guest,valid){
  if(!valid())return false;
  const image=await guest.capturePage();
  if(!valid()||image.isEmpty())return false;
  const size=image.getSize();
  if(size.width*size.height>4200000)return false;
  return visibleBeast({...size,data:image.toBitmap({scaleFactor:1})});
}
module.exports={visibleBeast,scanBeast};
