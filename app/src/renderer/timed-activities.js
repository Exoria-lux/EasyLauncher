'use strict';
window.mountTimedActivities=function(root,invoke,id){
 const events={battlefield:'仙界战场',arena:'仙界竞技场',war:'忍界大战',cross:'跨服忍战',beast:'组织通灵兽',fox:'九尾入侵'};
 const fairy=k=>k==='battlefield'||k==='arena';
 const days=[1,2,3,4,5,6,0];
 const roundLabels={enter:'录制开战',leave:'录制撤退',once:'开战并在 3 秒后撤退一次',native:'等待游戏自动开战后撤退一次'};
 function roundControls(k){
  const buttons=Object.keys(roundLabels).filter(a=>a!=='native'||k==='fox').map(a=>
   '<button type="button" data-kind="'+k+'" data-round="'+a+'">'+roundLabels[a]+'</button>').join('');
  return '<details class="activity-guide"><summary>单轮回放 · 实验性</summary>'+
   '<small>先开启鼠标记忆并手动进场。首次在地图录制开战单击，再在战斗中录制撤退单击。录制会实际点击，可能消耗次数。九尾原生自动战斗只需录制撤退。</small>'+
   '<small>使用相同地图、窗口大小和缩放。请自行核对目标、剩余次数并关闭遮挡弹窗。回放无法识别按钮，位置变化可能点偏。切换标签可停止。</small>'+
   buttons+'</details>';
 }
 function boss(k){
  const beast=k==='beast';
  const time=beast?'组织预约日 · 18:00–23:00':'每周四 · 20:10 进场，20:20 开战';
  const label=beast?'今日识别到活动时提醒':'进场和开战时提醒';
  const name=beast?'beastAuto':'fox';
  const record=beast?'<div class="activity-days">已用次数'+[0,1,2].map(n=>'<label><input type="radio" name="beastCount" value="'+n+'">'+n+' / 2</label>').join('')+'</div>':
    '<label>今日已领奖<input type="checkbox" name="foxDone"></label>';
  const manual=beast?'<details class="activity-guide"><summary>自定义预约提醒</summary>'+
    '<label>自定义时间<input type="text" maxlength="5" placeholder="HH:MM" name="beast"></label>'+
    '<div class="activity-days">'+days.map(d=>'<label><input type="checkbox" name="beast'+d+'">周'+'日一二三四五六'[d]+'</label>').join('')+'</div></details>':'';
  return '<section class="activity-boss"><h3>'+events[k]+(beast?'':' · 未经测试')+'</h3><div>'+time+'</div>'+
   (beast?'<small class="activity-hint" data-scan></small>':'<small class="activity-hint">先在游戏中开启自动战斗。仅在九尾活动内使用，助手无法区分其他战斗。</small>')+
   '<label><span>'+label+'</span><input type="checkbox" name="'+name+'"></label><small data-next="'+k+'"></small>'+
   '<button type="button" class="activity-auto" data-kind="'+k+'" data-round="auto">'+(beast?'自动抓捕（用完剩余次数）':'等待自动战斗并撤退一次')+'</button>'+
   '<small>实验性 · 请先手动进场，使用 1440 × 810 默认缩放。'+
   (beast?'自动点头像开战，战斗 3 秒后撤退，确认奖励并核对次数，最多两轮。':'周四 20:19–20:59 可启动，最多等 45 秒。战斗 3 秒后撤退，奖励请自行确认。')+
   '切换标签可停止。</small>'+
   '<details class="activity-guide"><summary>进场指引与手动记录</summary><p>'+
   (beast?'组织通灵兽 → 抓捕 → 核对难度 → 立即参加。':'请核对游戏里的活动名称和战斗状态。')+'</p>'+
   '<small>记录仅供自己查看，零点重置，不控制自动战斗。</small>'+record+
   '<button type="button" data-start="'+k+'">已进入战斗，计时 3 秒</button>'+
   '<small role="status" data-timer="'+k+'"></small>'+
   '<button type="button" data-reward="'+k+'">已在游戏确认奖励，记一次</button>'+
   '<small data-result="'+k+'"></small></details>'+manual+roundControls(k)+'</section>';
 }
 root.innerHTML='<form><fieldset disabled><div class="activity-boss-grid">'+boss('beast')+boss('fox')+'</div>'+
  '<h3>自动报名及进入 · 北京时间</h3>'+
  ['battlefield','arena'].map(k=>'<label><span>'+events[k]+'</span><small></small><input type="checkbox" name="'+k+'"></label>').join('')+
  '<details class="activity-guide"><summary>忍战提醒 · 北京时间，留空关闭</summary>'+
  ['war','cross'].map(k=>'<label><span>'+events[k]+'</span><input type="text" maxlength="5" placeholder="HH:MM" name="'+k+'"></label>').join('')+'</details>'+
  '<button type="submit">保存设置</button></fieldset><p role="status">正在读取角色设置…</p></form>';
 const form=root.querySelector('form'),fields=form.querySelector('fieldset'),status=form.querySelector('p[role=status]');
 let data,closed=false,interval,inFlight;
 const started=new Map();
 form.elements.beastAuto.onchange=()=>{if(form.elements.beastAuto.checked)form.elements.beast.value='';};
 form.elements.beast.oninput=()=>{if(form.elements.beast.value)form.elements.beastAuto.checked=false;};
 function progress(value){
  if(!data||data.value.beastDate!==value.beastDate)started.clear();
  form.elements.beastCount.value=String(value.beastCount||0);
  form.elements.foxDone.checked=!!value.foxDone;
  for(const k of ['beast','fox']){
   const done=k==='fox'?value.foxDone:value.beastCount===2;
   form.querySelector('[data-reward="'+k+'"]').disabled=!!done;
   form.querySelector('[data-start="'+k+'"]').disabled=!!done;
   if(done)started.delete(k);
   if(!started.has(k))form.querySelector('[data-timer="'+k+'"]').textContent='';
   form.querySelector('[data-result="'+k+'"]').textContent=done?
    '今天已记录完毕，请在游戏内确认结算后退出活动。':
    k==='beast'&&value.beastCount===1?'已记录一次。如果还有机会，可再点顶部头像。':'';
  }
 }
 const draw=()=>{
  const now=Date.now();
  for(const [k,start] of started){
   const left=Math.ceil((start+3000-now)/1000);
   form.querySelector('[data-timer="'+k+'"]').textContent=left>0?'还剩 '+left+' 秒':
    '计时结束。请自行决定是否撤退，看到奖励并点「确定」后再记录。';
  }
  for(const k of ['arena','battlefield']){
   const w=data.windows[k],d=Math.max(0,Math.ceil((w.start-now)/1000));
   const hint=d?Math.floor(d/86400)+' 天 '+new Date(d*1000).toISOString().slice(11,19):
    now>=w.end?'本场已结束':w.finished?'本场检查结束':data.value[k]?'本场监测中':'未开启';
   form.elements[k].previousElementSibling.textContent=(k==='arena'?'周六 15:30':'周二、周日 19:30')+' · '+hint;
  }
 };
 async function sync(save,reward){
  if(closed || (inFlight && (!save || inFlight.save)))return;
  // A user write supersedes a pending poll. Ignore its late response and cleanup.
  const request={save};
  inFlight=request;
  const value={};
  for(const k of ['battlefield','arena'])value[k]=form.elements[k].checked;
  for(const k of ['war','cross','beast'])value[k]=form.elements[k].value.trim();
  value.fox=form.elements.fox.checked?'20:10':'';
  value.foxDays=[4];
  value.beastAuto=form.elements.beastAuto.checked;
  if(save){
   value.beastDays=days.filter(d=>form.elements['beast'+d].checked);
   value.beastDate=data.value.beastDate;
   value.beastCount=Number(form.elements.beastCount.value);
   value.foxDone=form.elements.foxDone.checked;
   if(reward && (value.beastCount!==(data.value.beastCount||0)||value.foxDone!==!!data.value.foxDone)){
    status.textContent='请先保存手动修改的领奖记录';inFlight=null;return;
   }
   fields.disabled=true;
  }
  try{
   const payload=reward?{reward,date:data.value.beastDate,token:data.token}:save?{value,token:data.token}:data?null:{scan:true};
   const next=await invoke('timed-activities',id,payload);
   if(closed||inFlight!==request)return;
   if(!save&&data&&data.token!==next.token){status.textContent='角色或配置已变化，请重新打开活动页';clearInterval(interval);data=null;return;}
   if(!data||save||data.value.beastDate!==next.value.beastDate){
    if(reward)started.delete(reward);
    progress(next.value);
   }
   form.querySelector('[data-scan]').textContent=next.beastSeen?'今日已识别到「通灵兽抓捕」，请以游戏剩余次数为准。':
    '请在游戏「日常锻炼 → 限时活动」中找到「通灵兽抓捕」，保持该行可见后再打开本页。';
   for(const k of ['beast','fox']){
    const at=next.nextAt?.[k];
    const when=at?new Date(at+28800000).toISOString().slice(5,16).replace('T',' '):k==='beast'&&next.value.beastAuto?'今日暂无待提醒场次':'关闭';
    form.querySelector('[data-next="'+k+'"]').textContent='已保存的下次提醒 · '+when;
   }
   if(!data||(save&&!reward)){
    for(const d of days)form.elements['beast'+d].checked=(next.value.beastDays||days).includes(d);
    form.elements.beastAuto.checked=!!next.value.beastAuto;
    for(const k of Object.keys(events))form.elements[k][fairy(k)||k==='fox'?'checked':'value']=k==='fox'?!!next.value[k]:next.value[k];
    status.textContent=save?'设置已保存':'';
   }
   if(reward)status.textContent='已保存领奖记录。其他设置如有改动，请另点保存设置。';
   data=next;draw();
  }catch(e){if(!closed&&inFlight===request)status.textContent=e.message;}
  finally{if(inFlight===request){inFlight=null;fields.disabled=!data;}}
 }
 for(const button of form.querySelectorAll('[data-start]')){
  button.onclick=()=>{if(data){started.set(button.dataset.start,Date.now());draw();}};
 }
 for(const button of form.querySelectorAll('[data-reward]')){
  button.onclick=e=>{if(data&&e.detail<=1)sync(true,button.dataset.reward);};
 }
 for(const button of form.querySelectorAll('[data-round]')){
  button.onclick=()=>{
   if(!data||inFlight?.save)return;
   const {kind,round:action}=button.dataset;
   const label=events[kind]+' · '+(action==='auto'?
    (kind==='beast'?'将消耗当前剩余攻击次数（最多两次），每次战斗 3 秒后撤退并确认奖励':
    '未经测试。请确认当前是九尾活动，程序无法辨别其他战斗，将自动撤退一次，可能影响奖励'):roundLabels[action]);
   if(!window.confirm(label+'。确认已手动进场且画面无遮挡？操作将实际生效，可能消耗挑战次数。未保存的设置会丢失。'))return;
   const token=data.token;
   window.EasyDailyPanel.close();
   invoke('activity-round',id,{action,kind,token}).catch(e=>window.alert(e.message));
  };
 }
 form.onsubmit=e=>{e.preventDefault();if(data)sync(true);};
 let ticks=0;
 interval=setInterval(()=>{if(data)draw();if(++ticks%15===0)sync(false);},1000);
 sync(false);
 return ()=>{closed=true;clearInterval(interval);};
};
