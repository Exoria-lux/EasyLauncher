'use strict';
const {randomBytes} = require('crypto');

function callGvg(action,id,mode) {
  const movies = [...document.querySelectorAll('object,embed')].filter(m=>typeof m.easyGvg==='function');
  return movies.length===1 ? movies[0].easyGvg(action,id,mode) : 'unavailable';
}

function windowAt(now) {
  const day = Math.floor((now+28800000)/86400000);
  const start = day*86400000+11*3600000;
  return {day,active:now>=start && now<start+14400000};
}

class Gvg {
  constructor(controller,mode,clock={now:Date.now,setTimeout,clearTimeout}) {
    this.controller=controller;
    this.mode=mode;
    this.clock=clock;
    this.message='等待角色就绪';
    this.completed=new Set();
    this.schedule(3000);
  }
  stop() {
    this.stopped=true;
    this.clock.clearTimeout(this.timer);
  }
  schedule(ms) {
    if(!this.stopped)this.timer=this.clock.setTimeout(()=>this.tick(),ms);
  }
  async tick() {
    const c=this.controller, w=windowAt(this.clock.now());
    if(this.stopped)return;
    if(!w.active || !c.hasAuthenticatedPlayer() || c.readyContexts.size!==1) {
      this.request=null;
      this.message=w.active?'等待角色就绪':'等待北京时间 19:00';
      this.schedule(w.active?10000:30000);
      return;
    }
    const [contextId]=c.readyContexts;
    const valid=()=>{
      const current=windowAt(this.clock.now());
      return !this.stopped && current.active && current.day===w.day && c.hasAuthenticatedPlayer() &&
        c.readyContexts.size===1 && c.readyContexts.has(contextId);
    };
    if(this.day!==w.day) {
      this.day=w.day;
      this.completed.clear();
      this.attempt=null;
      this.request=null;
    }
    const now=this.clock.now();
    const poll=this.request?.contextId===contextId && now-this.request.at<9000;
    if(!poll)this.request={contextId,at:now,id:randomBytes(12).toString('hex')};
    const {id}=this.request;
    const call=async(action,mode)=>{
      const args=[action,id,mode].map(v=>JSON.stringify(v)).join(',');
      const response=await c.api.sendCommand('Runtime.evaluate',{
        contextId,returnByValue:true,expression:'('+callGvg.toString()+')('+args+')'
      });
      return response?.result?.value;
    };
    let delay=20000;
    try {
      const result=await call(poll?'poll':'query',this.mode);
      if(!valid()){this.request=null;return;}
      if(result==='pending' && this.clock.now()-now<9000) {
        this.message='正在查询忍战资格';
        delay=1000;
        return;
      }
      this.request=null;
      if(result==='inside:cross'||result==='inside:war') {
        const kind=result.slice(7);
        if(this.attempt?.kind===kind && this.attempt.contextId===contextId && now-this.attempt.at<60000)
          this.completed.add(this.attempt.key);
        this.attempt=null;
        this.message=kind==='cross'?'跨服战场已打开':'普通战场已打开';
        return;
      }
      const ready=/^ready:(\d+):([01])([01])$/.exec(result);
      if(!ready || !poll) {
        this.message=result==='busy'?'角色忙碌，暂停进入':result==='loading'?'等待忍战模块加载':'未确认忍战状态，稍后重试';
        return;
      }
      const [,round,war,cross]=ready;
      const kind=this.mode!=='war' && cross==='1'?'cross':this.mode!=='cross' && war==='1'?'war':null;
      const key=kind+':'+round;
      if(!kind){this.message='当前不可进入';return;}
      if(this.completed.has(key)){this.message='第 '+round+' 轮已进入';return;}
      if(this.attempt && this.clock.now()-this.attempt.at<15000){delay=5000;return;}
      this.attempt={kind,key,contextId,at:this.clock.now()};
      const sent=await call('enter',kind);
      if(!valid())return;
      if(sent!=='sent')this.attempt=null;
      this.message=sent==='loading'?'等待忍战模块加载':sent==='sent'?'第 '+round+' 轮已请求进入，等待确认':'未确认进场，稍后重试';
      delay=sent==='sent'?5000:20000;
    } catch {
      this.request=null;
      this.message='忍战查询失败，稍后重试';
    } finally { this.schedule(delay); }
  }
}
module.exports={Gvg,windowAt};
