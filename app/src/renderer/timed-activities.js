'use strict';
window.mountTimedActivities=function(root,invoke,id){
 const events={battlefield:'仙界战场',arena:'仙界竞技场',beast:'组织通灵兽',fox:'九尾入侵'};
 const days=[1,2,3,4,5,6,0];
 function boss(k){
  const beast=k==='beast';
  const timing=beast?'组织预约 · 每周最多两轮，每轮两次':'每周四 · 20:10 进场，20:20 开战';
  const hint=beast?'自动检查是否开放，未开放就跳过。进场后按剩余次数开战，每次战斗 3 秒后撤退并确认奖励。':
   '进场后请开启游戏自带的自动战斗。默认只进场，不会撤退。';
  return '<section class="activity-boss"><h3>'+events[k]+(beast?'':' · 未经测试')+'</h3><div>'+timing+'</div>'+
   '<small class="activity-hint">'+hint+'</small>'+
   (beast?'<label><span>自动抓捕组织通灵兽</span><input type="checkbox" name="beastCapture"></label>'+
    '<div data-schedule hidden><div class="activity-days">'+
    '<label><input type="radio" name="beastMode" value="auto" checked>自动识别</label>'+
    '<label><input type="radio" name="beastMode" value="manual">手动设置</label></div>'+
    '<div data-reservation hidden><div class="activity-days">'+days.map((d,i)=>
     '<label><input type="checkbox" data-day="'+d+'">周'+'一二三四五六日'[i]+'</label>').join('')+
    '</div><label><span>预约时间（北京时间）</span><input type="text" name="captureTime" maxlength="5" value="18:00"></label></div>'+
    '<small data-policy></small><small data-capture></small></div>':
    '<label>本次开战 3 秒后撤退一次<input type="checkbox" name="retreat"></label>')+
   '<button type="button" class="activity-auto" data-kind="'+k+'" data-round="auto">'+(beast?'检查并抓捕':'进入九尾')+'</button>'+
   '</section>';
 }
 root.innerHTML='<form><fieldset disabled><div class="activity-boss-grid">'+boss('beast')+boss('fox')+'</div>'+
  '<h3>自动报名及进入 · 北京时间</h3>'+
  ['battlefield','arena'].map(k=>'<label><span>'+events[k]+'</span><small></small><input type="checkbox" name="'+k+'"></label>').join('')+
  '<button type="submit">保存设置</button></fieldset><p role="status">正在读取角色设置…</p></form>';
 const form=root.querySelector('form'),fields=form.querySelector('fieldset'),status=form.querySelector('p[role=status]');
 let data,closed=false,interval,inFlight;
 form.elements.retreat.onchange=()=>{
  form.querySelector('[data-kind=fox]').textContent=form.elements.retreat.checked?'进场并等待撤退':'进入九尾';
 };
 const reservations=[...form.querySelectorAll('[data-day]')];
 function showSchedule(){
  const manual=form.elements.beastMode.value==='manual';
  form.querySelector('[data-schedule]').hidden=!form.elements.beastCapture.checked;
  form.querySelector('[data-reservation]').hidden=!manual;
  form.querySelector('[data-policy]').textContent=(manual?'每周选 1–2 天，预约时间起至 23:00':'每天 18:00–23:00（北京时间）')+
   '，角色在前台且空闲时每分钟检查。保存后生效，自动消耗剩余次数。';
 }
 form.elements.beastCapture.onchange=showSchedule;
 for(const mode of form.querySelectorAll('[name=beastMode]'))mode.onchange=showSchedule;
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
  if(save){
   value.beastCapture=form.elements.beastCapture.checked;
   value.beastMode=form.elements.beastMode.value;
   value.captureDays=reservations.filter(el=>el.checked).map(el=>Number(el.dataset.day));
   value.captureTime=form.elements.captureTime.value.trim();
   if(!value.beastCapture||value.beastMode==='auto'){
    value.captureTime=data.value.captureTime||'18:00';
    value.captureDays=data.value.captureDays||[];
   }
   if(value.beastCapture&&!data.value.beastCapture&&
      !window.confirm('保存后该角色会在活动开放时自动进场，用完剩余攻击次数。切换标签可停止，当天不会自动重试。确认开启？')){
    inFlight=null;return;
   }
   fields.disabled=true;
  }
  try{
   const payload=save?{value,token:data.token}:null;
   const next=await invoke('timed-activities',id,payload);
   if(closed||inFlight!==request)return;
   if(!save&&data&&data.token!==next.token){status.textContent='角色或配置已变化，请重新打开活动页';clearInterval(interval);data=null;return;}
   form.querySelector('[data-capture]').textContent=next.captureStatus||'';
   if(!data||save){
    form.elements.beastCapture.checked=!!next.value.beastCapture;
    form.elements.beastMode.value=next.value.beastMode||'auto';
    form.elements.captureTime.value=next.value.captureTime||'18:00';
    for(const el of reservations)el.checked=(next.value.captureDays||[]).includes(Number(el.dataset.day));
    showSchedule();
    for(const k of ['battlefield','arena'])form.elements[k].checked=next.value[k];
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
   if(!window.confirm(message+'切换标签可停止。未保存的设置会丢失。确定继续？'))return;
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
