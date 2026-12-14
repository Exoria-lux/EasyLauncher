package
{
   import flash.display.DisplayObject;
   import flash.display.Sprite;
   import flash.display.Stage;
   import flash.events.Event;
   import flash.events.FocusEvent;
   import flash.events.KeyboardEvent;
   import flash.events.MouseEvent;
   import flash.external.ExternalInterface;
   import flash.text.TextField;
   import flash.text.TextFieldType;
   import flash.text.TextFormat;
   import flash.utils.describeType;
   import flash.utils.getDefinitionByName;
   import flash.utils.getQualifiedClassName;
   import flash.utils.setInterval;
   import flash.utils.setTimeout;
   
   public class EasyAwaken
   {
      
      private static var entry:Object;
      
      private static var owner:Object;
      
      private static var overlay:Sprite;
      
      private static var pane:Sprite;
      
      private static var list:TextField;
      
      private static var status:TextField;
      
      private static var runButton:Sprite;
      
      private static var prevButton:Sprite;
      
      private static var nextButton:Sprite;
      
      private static var countField:TextField;
      
      private static var targetField:TextField;
      
      private static var page:int;
      
      private static var index:int;
      
      private static var running:Boolean;
      
      private static var pending:Object;
      
      private static var done:Function;
      
      private static const TITLE:String = "一键觉醒";
      
      private static const PAGE_SIZE:int = 10;
      
      private static const NAMES:Array = ["绿","蓝","紫","橙","红"];
      
      private static const BASES:Array = [0,1,5,9,14];
      
      private static var matches:Array = [];
      
      private static var count:int = 0;
      
      private static var target:int = 9;
      
      private static var host:Object = null;
      
      private static var attempts:int = 0;
      
      private static var awakenLogged:Boolean = false;
      
      private static var pass:int = 0;
      
      private static var progress:Boolean = false;
      
      private static var handled:int = 0;
      
      private static var runItems:Array = [];
      
      private static var stageWarned:Boolean = false;
      
      private static var ticks:int = 0;
      
      public function EasyAwaken()
      {
         super();
      }
      
      private static function log(msg:String) : void
      {
         try
         {
            ExternalInterface.call("console.log","[EasyAwaken] " + msg);
         }
         catch(e:Error)
         {
         }
      }
      
      public static function install() : void
      {
         setInterval(tick,700);
         log("installed v22");
      }
      
      private static function stageRoot() : DisplayObject
      {
         var lm:Class;
         var s:Object;
         try
         {
            lm = cls2("com.tencent.morefun.naruto.plugin.ui.layer.LayerManager","ui.layer.LayerManager");
            if(!lm)
            {
               if(!stageWarned)
               {
                  stageWarned = true;
                  log("LayerManager not found");
               }
               return null;
            }
            s = lm["singleton"];
            return s ? s.stage as DisplayObject : null;
         }
         catch(e:Error)
         {
            return null;
         }
      }
      
      private static function walk(root:Object, test:Function, max:int = 8000) : Object
      {
         var stack:Array;
         var seen:int;
         var node:Object;
         var box:Object;
         var n:int;
         var i:int;
         if(!root)
         {
            return null;
         }
         stack = [root];
         seen = 0;
         while(stack.length && seen++ < max)
         {
            node = stack.pop();
            if(node)
            {
               if(test(node))
               {
                  return node;
               }
               box = node as Object;
               n = 0;
               try
               {
                  n = int(box.numChildren);
               }
               catch(e:Error)
               {
                  n = 0;
               }
               i = 0;
               while(i < n)
               {
                  stack.push(box.getChildAt(i));
                  i++;
               }
            }
         }
         return null;
      }
      
      private static function tick() : void
      {
         var st:DisplayObject;
         var p:Object;
         var auto:Object;
         if(entry && entry.stage)
         {
            return;
         }
         var _loc3_:int = int(ticks + 1);
         ticks = _loc3_;
         st = stageRoot();
         if(!st)
         {
            if(ticks % 15 === 0)
            {
               log("waiting stage " + ticks);
            }
            return;
         }
         p = walk(st,function(o:Object):Boolean
         {
            var n:String = "";
            try
            {
               n = getQualifiedClassName(o);
            }
            catch(e:Error)
            {
            }
            return n.indexOf("::AwakePanelView") >= 0;
         });
         if(!p)
         {
            if(ticks % 15 === 0)
            {
               log("panel not found " + ticks);
            }
            return;
         }
         auto = null;
         try
         {
            auto = p["autoAwakeButton"];
         }
         catch(e:Error)
         {
         }
         if(!auto)
         {
            auto = walk(p,function(o:Object):Boolean
            {
               var n:String = "";
               try
               {
                  n = String(o.name);
               }
               catch(e:Error)
               {
               }
               return n.toLowerCase().indexOf("autoawake") >= 0;
            });
         }
         if(!auto || !auto.parent)
         {
            if(ticks % 15 === 0)
            {
               log("auto button not found");
            }
            return;
         }
         if(!entry)
         {
            log("panel found, binding");
         }
         bind(auto,null);
      }
      
      private static function cls(name:String) : Class
      {
         try
         {
            return getDefinitionByName(name) as Class;
         }
         catch(e:Error)
         {
            return null;
         }
      }
      
      private static function cls2(a:String, b:String) : Class
      {
         var c:Class = cls(a);
         return c ? c : cls(b);
      }
      
      private static function clsFrom(names:Array) : Class
      {
         var n:String;
         var c:Class;
         var domain:Object;
         var m:String;
         var alt:String;
         var c2:Object;
         var c3:Object;
         for each(n in names)
         {
            try
            {
               c = getDefinitionByName(n) as Class;
               if(c)
               {
                  return c;
               }
            }
            catch(e:Error)
            {
            }
         }
         domain = null;
         try
         {
            domain = host.loaderInfo.applicationDomain;
         }
         catch(e2:Error)
         {
         }
         if(domain)
         {
            for each(m in names)
            {
               alt = m.replace(/\.([A-Za-z0-9_]+)$/,"::$1");
               try
               {
                  c2 = domain.getDefinition(m);
                  if(c2)
                  {
                     return c2 as Class;
                  }
               }
               catch(e3:Error)
               {
               }
               try
               {
                  c3 = domain.getDefinition(alt);
                  if(c3)
                  {
                     return c3 as Class;
                  }
               }
               catch(e4:Error)
               {
               }
            }
         }
         return null;
      }
      
      private static function sprite() : Sprite
      {
         return new (cls("flash.display.Sprite"))() as Sprite;
      }
      
      private static function stageName(s:int) : String
      {
         if(s <= 0)
         {
            return "绿";
         }
         var i:int = 0;
         var k:int = 1;
         while(k < BASES.length)
         {
            if(s >= BASES[k])
            {
               i = k;
            }
            k++;
         }
         var n:int = s - BASES[i];
         return n === 0 ? NAMES[i] : NAMES[i] + "+" + n;
      }
      
      public static function bind(anchor:Object, from:Object) : void
      {
         var lb:TextField;
         try
         {
            if(owner !== from || entry && entry.parent !== anchor.parent)
            {
               if(entry)
               {
                  detach(null);
               }
               owner = from;
            }
            host = anchor;
            if(!anchor.visible)
            {
               if(entry)
               {
                  entry.visible = false;
               }
               close(null);
               return;
            }
            if(!entry)
            {
               entry = sprite();
               entry.graphics.lineStyle(2,14200669);
               entry.graphics.beginFill(7682844);
               entry.graphics.drawRoundRect(0,0,104,30,8);
               entry.graphics.endFill();
               lb = new TextField();
               lb.defaultTextFormat = new TextFormat("_sans",15,16772530,true,null,null,null,null,"center");
               lb.text = TITLE;
               lb.width = 104;
               lb.height = 24;
               lb.y = 4;
               lb.mouseEnabled = false;
               entry.addChild(lb);
               entry.buttonMode = true;
               entry.addEventListener(MouseEvent.CLICK,open);
               entry.addEventListener(Event.REMOVED_FROM_STAGE,detach);
               anchor.parent.addChild(entry);
               log("entry added");
            }
            entry.width = anchor.width;
            entry.height = anchor.height;
            entry.x = anchor.x;
            entry.y = anchor.y + anchor.height + 6;
            entry.visible = true;
         }
         catch(e:Error)
         {
            log("bind failed " + e.message);
         }
      }
      
      private static function detach(event:Event) : void
      {
         var b:Object;
         close(null);
         b = event ? event.currentTarget : entry;
         if(!b)
         {
            return;
         }
         try
         {
            b.removeEventListener(Event.REMOVED_FROM_STAGE,detach);
            b.removeEventListener(MouseEvent.CLICK,open);
            if(b.parent)
            {
               b.parent.removeChild(b);
            }
            b.dispose();
         }
         catch(e:Error)
         {
         }
         if(entry === b)
         {
            owner = null;
            entry = null;
         }
      }
      
      private static function maxCount() : int
      {
         return matches ? matches.length : 0;
      }
      
      private static function numberInput(parent:Sprite, x:int, y:int, w:int, h:int) : TextField
      {
         var f:TextField = new TextField();
         f.type = TextFieldType.INPUT;
         f.border = true;
         f.background = true;
         f.backgroundColor = 926000;
         f.borderColor = 9142366;
         f.defaultTextFormat = new TextFormat("_sans",14,16314330,false,null,null,null,null,"center");
         f.restrict = "0-9";
         f.maxChars = 3;
         f.selectable = true;
         f.x = x;
         f.y = y;
         f.width = w;
         f.height = h;
         parent.addChild(f);
         f.addEventListener(FocusEvent.FOCUS_IN,function(e:Event):void
         {
            try
            {
               (f.stage as Stage).focus = f;
            }
            catch(er:Error)
            {
            }
         });
         f.addEventListener(KeyboardEvent.KEY_UP,function(e:KeyboardEvent):void
         {
            var raw:String = f.text.replace(/[^0-9]/g,"");
            var v:int = raw === "" ? 0 : int(raw);
            count = v <= 0 ? 0 : Math.min(maxCount(),v);
            status.text = "符合条件 " + maxCount() + " 名 · 本次处理 " + (count === 0 ? "全部" : count) + " · 目标 " + stageName(target);
            (runButton.getChildAt(0) as TextField).text = running ? "停止" : "一键觉醒";
         });
         return f;
      }
      
      private static function text(parent:Sprite, value:String, x:int, y:int, w:int, h:int, size:int = 14) : TextField
      {
         var f:TextField = new TextField();
         f.defaultTextFormat = new TextFormat("_sans",size,16314330);
         f.selectable = false;
         f.mouseEnabled = false;
         f.x = x;
         f.y = y;
         f.width = w;
         f.height = h;
         f.text = value;
         parent.addChild(f);
         return f;
      }
      
      private static function button(label:String, x:int, y:int, w:int, h:int, click:Function) : Sprite
      {
         var c:Sprite = sprite();
         c.x = x;
         c.y = y;
         c.graphics.lineStyle(1,9142366);
         c.graphics.beginFill(1657705);
         c.graphics.drawRoundRect(0,0,w,h,6,6);
         c.graphics.endFill();
         text(c,label,8,(h - 20) / 2,w - 12,20);
         c.mouseChildren = false;
         c.buttonMode = true;
         c.addEventListener(MouseEvent.CLICK,click);
         return c;
      }
      
      private static function open(event:MouseEvent) : void
      {
         if(overlay || !entry.stage)
         {
            return;
         }
         try
         {
            overlay = sprite();
            pane = sprite();
            overlay.addChild(pane);
            pane.graphics.lineStyle(1,12428920);
            pane.graphics.beginFill(1255485);
            pane.graphics.drawRoundRect(0,0,500,380,12,12);
            pane.graphics.endFill();
            text(pane,TITLE,18,12,320,26,19);
            pane.addChild(button("关闭",425,12,54,26,close));
            text(pane,"数量",18,50,40,22);
            pane.addChild(button("-",60,47,26,26,function(e:MouseEvent):void
            {
               count = Math.max(1,Math.min(maxCount(),count - 1));
               refresh();
            }));
            countField = numberInput(pane,90,47,60,26);
            pane.addChild(button("+",152,47,26,26,function(e:MouseEvent):void
            {
               count = Math.min(maxCount(),Math.max(1,count + 1));
               refresh();
            }));
            text(pane,"目标",200,50,40,22);
            pane.addChild(button("-",242,47,26,26,function(e:MouseEvent):void
            {
               target = Math.max(0,target - 1);
               refresh();
            }));
            targetField = text(pane,stageName(target),272,50,70,22);
            pane.addChild(button("+",344,47,26,26,function(e:MouseEvent):void
            {
               target = Math.min(22,target + 1);
               refresh();
            }));
            list = text(pane,"",18,86,458,214);
            list.multiline = true;
            status = text(pane,"",18,304,460,22);
            prevButton = button("上一页",18,336,67,26,changePage);
            pane.addChild(prevButton);
            nextButton = button("下一页",92,336,67,26,changePage);
            pane.addChild(nextButton);
            runButton = button("一键觉醒",340,336,139,26,toggle);
            pane.addChild(runButton);
            entry.stage.addChild(overlay);
            entry.stage.addEventListener(Event.RESIZE,resize);
            resize(null);
            load();
         }
         catch(e:Error)
         {
            close(null);
         }
      }
      
      private static function resize(event:Event) : void
      {
         var st:Object = overlay.stage;
         overlay.graphics.clear();
         overlay.graphics.beginFill(0,0.52);
         overlay.graphics.drawRect(0,0,st.stageWidth,st.stageHeight);
         overlay.graphics.endFill();
         var s:Number = Math.min(1,st.stageWidth / 520,st.stageHeight / 400);
         pane.scaleX = pane.scaleY = s;
         pane.x = (st.stageWidth - 500 * s) / 2;
         pane.y = (st.stageHeight - 380 * s) / 2;
      }
      
      private static function close(event:MouseEvent) : void
      {
         running = false;
         if(overlay)
         {
            try
            {
               if(overlay.stage)
               {
                  overlay.stage.removeEventListener(Event.RESIZE,resize);
               }
               if(overlay.parent)
               {
                  overlay.parent.removeChild(overlay);
               }
            }
            catch(e:Error)
            {
            }
         }
         overlay = null;
         pane = null;
         list = null;
         status = null;
         runButton = null;
         prevButton = null;
         nextButton = null;
         countField = null;
         targetField = null;
         matches = [];
         runItems = [];
      }
      
      private static function model() : Object
      {
         var app:Class;
         try
         {
            app = cls("base.ApplicationData");
            return app["singleton"]["getModel"]("ninja");
         }
         catch(e:Error)
         {
            return null;
         }
      }
      
      private static function lvOf(n:Object) : int
      {
         try
         {
            return int(n["levelUpgrade"]);
         }
         catch(e:Error)
         {
            return -1;
         }
      }
      
      private static function fieldsOf(o:Object) : String
      {
         var dt:XML;
         var v:XML;
         var nm:String;
         var val:Object;
         var out:Array = [];
         try
         {
            dt = describeType(o);
            for each(v in dt..variable)
            {
               nm = String(v.@name);
               val = null;
               try
               {
                  val = o[nm];
               }
               catch(e:Error)
               {
               }
               if(!(val === null || val === undefined))
               {
                  if(typeof val !== "object")
                  {
                     out.push(nm + "=" + val);
                  }
               }
            }
         }
         catch(e2:Error)
         {
         }
         return out.join(" ");
      }
      
      private static function stageOf(n:Object) : int
      {
         var k:String;
         var v:Object;
         var a:Object = null;
         try
         {
            a = n["awaken"];
         }
         catch(e:Error)
         {
         }
         if(a)
         {
            for each(k in ["level","awakeLevel","awakenLevel","stage","value","lv"])
            {
               try
               {
                  v = a[k];
                  if(v !== null && v !== undefined)
                  {
                     return int(v);
                  }
               }
               catch(e2:Error)
               {
               }
            }
            if(!awakenLogged)
            {
               awakenLogged = true;
               log("awaken fields: " + fieldsOf(a));
            }
         }
         return lvOf(n);
      }
      
      private static function byId(id:Object) : Object
      {
         var d:Object;
         var m:Object = model();
         if(!m)
         {
            return null;
         }
         d = null;
         try
         {
            d = m["allNinjaInfo"];
         }
         catch(e:Error)
         {
         }
         if(!d)
         {
            return null;
         }
         try
         {
            return d[id];
         }
         catch(e2:Error)
         {
            return null;
         }
      }
      
      private static function load() : void
      {
         var d:Object;
         var all:Array;
         var k:Object;
         var n:Object;
         matches = [];
         page = 0;
         var m:Object = model();
         if(!m)
         {
            status.text = "忍者数据尚未加载";
            draw();
            return;
         }
         d = null;
         try
         {
            d = m["allNinjaInfo"];
         }
         catch(e:Error)
         {
         }
         if(!d)
         {
            status.text = "忍者数据尚未加载";
            draw();
            return;
         }
         all = [];
         for(k in d)
         {
            n = null;
            try
            {
               n = d[k];
            }
            catch(e2:Error)
            {
            }
            if(n)
            {
               if(n["hasNinja"] !== false)
               {
                  if(n["isOtherPlayer"] !== true)
                  {
                     if(n["isPackage"] !== true)
                     {
                        if(stageOf(n) >= 0)
                        {
                           if(stageOf(n) < target)
                           {
                              all.push(n);
                           }
                        }
                     }
                  }
               }
            }
         }
         all.sort(function(a:Object, b:Object):int
         {
            return stageOf(a) - stageOf(b);
         });
         matches = all;
         if(count > all.length)
         {
            count = all.length;
         }
         status.text = all.length ? "符合条件 " + all.length + " 名 · 本次处理 " + (count === 0 ? "全部" : count) + " · 目标 " + stageName(target) : "没有低于 " + stageName(target) + " 的已拥有忍者";
         draw();
      }
      
      private static function refresh() : void
      {
         if(countField)
         {
            countField.text = count === 0 ? "" : String(count);
         }
         if(targetField)
         {
            targetField.text = stageName(target);
         }
         if(!running)
         {
            load();
         }
      }
      
      private static function changePage(event:MouseEvent) : void
      {
         var next:int = page + (event.currentTarget === prevButton ? -1 : 1);
         if(next >= 0 && next * PAGE_SIZE < matches.length)
         {
            page = next;
            draw();
         }
      }
      
      private static function draw() : void
      {
         var lines:Array;
         var i:int;
         var n:Object;
         var name:String;
         var t:TextField;
         if(!list)
         {
            return;
         }
         lines = [];
         i = page * PAGE_SIZE;
         while(i < Math.min(matches.length,(page + 1) * PAGE_SIZE))
         {
            n = matches[i];
            name = "忍者 " + n["id"];
            try
            {
               if(n["cfg"] && n["cfg"]["name"])
               {
                  name = String(n["cfg"]["name"]);
               }
            }
            catch(e:Error)
            {
            }
            lines.push(i + 1 + ".  " + name + "　Lv " + n["level"] + "　" + stageName(stageOf(n)));
            i++;
         }
         list.text = lines.join("\n");
         prevButton.alpha = page > 0 ? 1 : 0.45;
         nextButton.alpha = (page + 1) * PAGE_SIZE < matches.length ? 1 : 0.45;
         runButton.alpha = matches.length ? 1 : 0.45;
         t = runButton.getChildAt(0) as TextField;
         if(t)
         {
            t.text = running ? "停止" : "一键觉醒";
         }
      }
      
      private static function toggle(event:MouseEvent) : void
      {
         if(running)
         {
            finish("已停止");
            return;
         }
         if(pending)
         {
            status.text = "正在等待上一条觉醒请求结束";
            return;
         }
         load();
         if(!matches.length)
         {
            return;
         }
         runItems = count > 0 && matches.length > count ? matches.slice(0,count) : matches.slice();
         running = true;
         index = 0;
         attempts = 0;
         pass = 0;
         progress = false;
         handled = 0;
         draw();
         nextNinja();
      }
      
      private static function issue(command:Object, callback:Function) : void
      {
         pending = command;
         done = function(event:Event):void
         {
            var ok:Boolean;
            try
            {
               command.removeEventListener("finish",done);
               command.removeEventListener("faild",done);
            }
            catch(e:Error)
            {
            }
            pending = null;
            done = null;
            if(!running || !overlay)
            {
               return;
            }
            ok = event.type == "finish";
            try
            {
               if(!ok || "ecode" in command && int(command.ecode) != 0 || "errorCode" in command && int(command.errorCode) != 0)
               {
                  ok = false;
               }
            }
            catch(e2:Error)
            {
               ok = false;
            }
            callback(ok);
         };
         command.addEventListener("finish",done);
         command.addEventListener("faild",done);
         try
         {
            command.call();
         }
         catch(e3:Error)
         {
            try
            {
               command.removeEventListener("finish",done);
               command.removeEventListener("faild",done);
            }
            catch(e4:Error)
            {
            }
            pending = null;
            done = null;
            callback(false);
         }
      }
      
      private static function nextNinja() : void
      {
         var n:Object;
         var cur:int;
         var cmd:Object;
         var c:Class;
         if(!overlay || !running)
         {
            return;
         }
         if(index >= runItems.length)
         {
            if(progress && pass < 3)
            {
               var _loc3_:int = int(pass + 1);
               pass = _loc3_;
               progress = false;
               index = 0;
               attempts = 0;
               load();
               runItems = count > 0 && matches.length > count ? matches.slice(0,count) : matches.slice();
               if(runItems.length)
               {
                  status.text = "第 " + (pass + 1) + " 轮补充";
                  setTimeout(nextNinja,300);
                  return;
               }
            }
            finish("完成 · 处理 " + handled + " 名忍者");
            return;
         }
         n = runItems[index];
         cur = stageOf(n);
         if(cur < 0 || cur >= target)
         {
            _loc3_ = int(index + 1);
            index = _loc3_;
            attempts = 0;
            nextNinja();
            return;
         }
         if(attempts >= 3)
         {
            _loc3_ = int(index + 1);
            index = _loc3_;
            attempts = 0;
            setTimeout(nextNinja,120);
            return;
         }
         status.text = "觉醒 " + (index + 1) + "/" + runItems.length + " · " + stageName(cur) + " → " + stageName(target);
         cmd = null;
         c = clsFrom(["ninja.command.AwakenNinjaCommand","com.tencent.morefun.naruto.plugin.ninja.command.AwakenNinjaCommand"]);
         if(!c)
         {
            finish("找不到 AwakenNinjaCommand");
            log("cmd class not found");
            return;
         }
         try
         {
            cmd = new c();
         }
         catch(e:Error)
         {
            try
            {
               cmd = new c(n["sequence"]);
            }
            catch(e2:Error)
            {
            }
         }
         if(!cmd)
         {
            finish("命令构造失败");
            return;
         }
         try
         {
            cmd.seq = n["sequence"];
            cmd.awakeNinjaNum = 1;
            cmd.autoAwakenFlag = false;
         }
         catch(e3:Error)
         {
         }
         issue(cmd,function(ok:Boolean):void
         {
            var fresh:Object = byId(n["id"]);
            var after:int = stageOf(fresh ? fresh : n);
            if(after > cur)
            {
               attempts = 0;
               progress = true;
               var _loc5_:int = int(handled + 1);
               handled = _loc5_;
            }
            else
            {
               _loc5_ = int(attempts + 1);
               attempts = _loc5_;
            }
            setTimeout(nextNinja,250);
         });
      }
      
      private static function finish(message:String) : void
      {
         running = false;
         if(overlay)
         {
            status.text = message;
            draw();
         }
      }
   }
}

EasyAwaken.install();

