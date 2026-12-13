'use strict';
window.mountTimedActivities=function(root,invoke,id){
 const events={battlefield:'仙界战场',arena:'仙界竞技场',war:'忍界大战',cross:'跨服忍战',beast:'组织通灵兽',fox:'九尾入侵'};
 const fairy=k=>k==='battlefield'||k==='arena';
 const days=[1,2,3,4,5,6,0];
 function boss(k){
  const beast=k==='beast';
  const timing=beast?'组织预约 · 每周最多两轮，每轮两次':'每周四 · 20:10 进场，20:20 开战';
  const hint=beast?'自动检查是否开放，未开放就跳过。进场后按剩余次数开战，每次战斗 3 秒后撤退并确认奖励。':
   '进场后请开启游戏自带的自动战斗。默认只进场，不会撤退。';
  return '<section class="activity-boss"><h3>'+events[k]+(beast?'':' · 未经测试')+'</h3><div>'+timing+'</div>'+
   '<small class="activity-hint">'+hint+'</small>'+
   (beast?'<label>当天识别到活动时提醒<input type="checkbox" name="beastAuto"></label><small data-scan></small>':
    '<label>进场和开战时提醒<input type="checkbox" name="fox"></label>'+
    '<label>本次开战 3 秒后撤退一次<input type="checkbox" name="retreat"></label>')+
   '<button type="button" class="activity-auto" data-kind="'+k+'" data-round="auto">'+(beast?'检查并抓捕':'进入九尾')+'</button>'+
   '<small data-next="'+k+'"></small></section>';
 }
 root.innerHTML='<form><fieldset disabled><div class="activity-boss-grid">'+boss('beast')+boss('fox')+'</div>'+
  '<h3>自动报名及进入 · 北京时间</h3>'+
  ['battlefield','arena'].map(k=>'<label><span>'+events[k]+'</span><small></small><input type="checkbox" name="'+k+'"></label>').join('')+
  '<details class="activity-guide"><summary>忍战提醒 · 北京时间，留空关闭</summary>'+
  ['war','cross'].map(k=>'<label><span>'+events[k]+'</span><input type="text" maxlength="5" placeholder="HH:MM" name="'+k+'"></label>').join('')+'</details>'+
  '<button type="submit">保存设置</button></fieldset><p role="status">正在读取角色设置…</p></form>';
 const form=root.querySelector('form'),fields=form.querySelector('fieldset'),status=form.querySelector('p[role=status]');
 let data,closed=false,interval,inFlight;
 form.elements.retreat.onchange=()=>{
  form.querySelector('[data-kind=fox]').textContent=form.elements.retreat.checked?'进场并等待撤退':'进入九尾';
 };
 const draw=()=>{
  const now=Date.now();
  for(const k of ['arena','battlefield']){
   const w=data.windows[k],d=Math.max(0,Math.ceil((w.start-now)/1000));
   const hint=d?Math.floor(d/86400)+' 天 '+new Date(d*1000).toISOString().slice(11,19):
    now>=w.end?'本场已结束':w.finished?'本场检查结束':data.value[k]?'本场监测中':'未开启';
   form.elements[k].previousElementSibling.textContent=(k==='arena'?'周六 15:30':'周二、周日 19:30')+' · '+hint;
  }
 };
 async function sync(save){
  if(closed || (inFlight && (!save || inFlight.save)))return;
  // A user write supersedes a pending poll. Ignore its late response and cleanup.
  const request={save};
  inFlight=request;
  const value={};
  for(const k of ['battlefield','arena'])value[k]=form.elements[k].checked;
  for(const k of ['war','cross'])value[k]=form.elements[k].value.trim();
  value.fox=form.elements.fox.checked?'20:10':'';
  value.foxDays=[4];
  value.beastAuto=form.elements.beastAuto.checked;
  if(save){
   // Preserve earlier custom reminders without using manual records as quotas.
   value.beast=value.beastAuto?'':data.value.beast||'';
   value.beastDays=data.value.beastDays||days;
   value.beastDate=data.value.beastDate;
   value.beastCount=data.value.beastCount||0;
   value.foxDone=!!data.value.foxDone;
   fields.disabled=true;
  }
  try{
   const payload=save?{value,token:data.token}:data?null:{scan:true};
   const next=await invoke('timed-activities',id,payload);
   if(closed||inFlight!==request)return;
   if(!save&&data&&data.token!==next.token){status.textContent='角色或配置已变化，请重新打开活动页';clearInterval(interval);data=null;return;}
   form.querySelector('[data-scan]').textContent=next.beastSeen?'今天已识别到通灵兽抓捕。':'';
   for(const k of ['beast','fox']){
    const at=next.nextAt?.[k];
    const when=at?new Date(at+28800000).toISOString().slice(5,16).replace('T',' '):k==='beast'&&next.value.beastAuto?'今日暂无待提醒场次':'关闭';
    form.querySelector('[data-next="'+k+'"]').textContent='已保存的下次提醒 · '+when;
   }
   if(!data||save){
    form.elements.beastAuto.checked=!!next.value.beastAuto;
    for(const k of Object.keys(events).filter(k=>k!=='beast'))form.elements[k][fairy(k)||k==='fox'?'checked':'value']=k==='fox'?!!next.value[k]:next.value[k];
    status.textContent=save?'设置已保存':'';
   }
   data=next;draw();
  }catch(e){if(!closed&&inFlight===request)status.textContent=e.message;}
  finally{if(inFlight===request){inFlight=null;fields.disabled=!data;}}
 }
 for(const button of form.querySelectorAll('[data-round]')){
  button.onclick=()=>{
   if(!data||inFlight?.save)return;
   const {kind,round:action}=button.dataset;
   const retreat=kind==='fox'&&form.elements.retreat.checked;
   const message=kind==='beast'?'活动开放时会进场并用完剩余攻击次数（最多两次），每次战斗 3 秒后撤退并确认奖励。':
    retreat?'九尾未经实测。进场后请开启游戏自动战斗。检测到战斗持续 3 秒将撤退一次，可能影响奖励。':'九尾未经实测。本次仅进场，不会撤退。';
   if(!window.confirm(message+'切换标签可停止。未保存的提醒设置会丢失。确定继续？'))return;
   const token=data.token;
   window.EasyDailyPanel.close();
   invoke('activity-round',id,{action,kind,token,retreat}).catch(e=>window.alert(e.message));
  };
 }
 form.onsubmit=e=>{e.preventDefault();if(data)sync(true);};
 let ticks=0;
 interval=setInterval(()=>{if(data)draw();if(++ticks%15===0)sync(false);},1000);
 sync(false);
 return ()=>{closed=true;clearInterval(interval);};
};
