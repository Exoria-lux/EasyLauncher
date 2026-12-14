package {
    import flash.display.Sprite;
    import flash.utils.describeType;
    import flash.text.TextFieldType;
    import flash.events.FocusEvent;
    import flash.events.KeyboardEvent;
    import flash.display.Stage;
    import flash.display.DisplayObject;
    import flash.events.Event;
    import flash.events.MouseEvent;
    import flash.text.TextField;
    import flash.text.TextFormat;
    import flash.utils.getDefinitionByName;
    import flash.utils.setTimeout;
    import flash.utils.clearTimeout;
    import flash.utils.setInterval;
    import flash.utils.getQualifiedClassName;
    import flash.external.ExternalInterface;

    // 一键觉醒 v17 —— 参照 EasyFilteredPractice 的写法重做：
    //   · 命令一律“无参构造 + 赋值公开变量 + call()”，并用 finish/faild 串行等待；
    //   · 数据取 ninja.NinjaModel.allNinjaInfo（hasNinja / levelUpgrade）；
    //   · 面板复刻“按收集属性修行”的弹窗风格（列表 + 分页 + 一键按钮）。
    public class EasyAwaken {
        private static const TITLE:String = "一键觉醒";
        private static const PAGE_SIZE:int = 10;
        private static const NAMES:Array = ["绿", "蓝", "紫", "橙", "红"];
        private static const BASES:Array = [0, 1, 5, 9, 14];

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

        private static var matches:Array = [];
        private static var page:int;
        private static var index:int;
        private static var running:Boolean;
        private static var pending:Object;
        private static var done:Function;
        private static var count:int = 0;
        private static var target:int = 9;
        private static var host:Object = null;
        private static var attempts:int = 0;
        private static var awakenLogged:Boolean = false;
        private static var handled:int = 0;
        private static var runItems:Array = [];
        private static var stageWarned:Boolean = false;
        private static var ticks:int = 0;
        private static var runId:int = 0;          // 每次启动/停止递增，旧回调按它失效
        private static var nextTimer:uint = 0;     // 下一次推进的定时器
        private static var cmdTimer:uint = 0;      // 单条命令的超时定时器
        private static var stopMessage:String = null;

        private static function log(msg:String):void {
            try { ExternalInterface.call("console.log", "[EasyAwaken] " + msg); } catch (e:Error) {}
        }

        public static function install():void {
            // 插件域里 ExternalInterface.available 往往是 false，
            // 不能把它当启动前提：按钮和弹窗都只依赖舞台，不需要 JS 桥。
            setInterval(tick, 700);
            log("installed v22");
        }

        private static function stageRoot():DisplayObject {
            try {
                var lm:Class = cls2("com.tencent.morefun.naruto.plugin.ui.layer.LayerManager", "ui.layer.LayerManager");
                if (!lm) { if (!stageWarned) { stageWarned = true; log("LayerManager not found"); } return null; }
                var s:Object = lm["singleton"];
                return s ? (s.stage as DisplayObject) : null;
            } catch (e:Error) { return null; }
        }

        private static function walk(root:Object, test:Function, max:int = 8000):Object {
            if (!root) return null;
            var stack:Array = [root];
            var seen:int = 0;
            while (stack.length && seen++ < max) {
                var node:Object = stack.pop();
                if (!node) continue;
                if (test(node)) return node;
                var box:Object = node as Object;
                var n:int = 0;
                try { n = box.numChildren; } catch (e:Error) { n = 0; }
                for (var i:int = 0; i < n; i++) stack.push(box.getChildAt(i));
            }
            return null;
        }

        private static function tick():void {
            ticks++;
            // 入口的锚点（一键觉醒按钮）还在吗？不在就隐藏入口并关掉弹窗。
            if (entry) {
                var anchorOK:Boolean = false;
                try { anchorOK = host != null && host.stage != null && host.visible !== false; } catch (e0:Error) {}
                if (!anchorOK) {
                    try { entry.visible = false; } catch (e1:Error) {}
                    close(null);
                } else if (entry.stage) {
                    try {
                        var ny:Number = host.y + (host.height || 0) + 6;
                        if (entry.x != host.x) entry.x = host.x;
                        if (entry.y != ny) entry.y = ny;
                        if (entry.visible !== true) entry.visible = true;
                    } catch (e2:Error) {}
                }
            }
            if (entry && entry.stage && entry.visible) return;
            var st:DisplayObject = stageRoot();
            if (!st) { if (ticks % 15 === 0) log("waiting stage " + ticks); return; }
            var p:Object = walk(st, function(o:Object):Boolean {
                var n:String = "";
                try { n = getQualifiedClassName(o); } catch (e:Error) {}
                return n.indexOf("::AwakePanelView") >= 0;
            });
            if (!p) { if (ticks % 15 === 0) log("panel not found " + ticks); return; }
            var auto:Object = null;
            try { auto = p["autoAwakeButton"]; } catch (e:Error) {}
            if (!auto) auto = walk(p, function(o:Object):Boolean {
                var n:String = "";
                try { n = String(o.name); } catch (e:Error) {}
                return n.toLowerCase().indexOf("autoawake") >= 0;
            });
            if (!auto || !auto.parent) { if (ticks % 15 === 0) log("auto button not found"); return; }
            if (!entry) log("panel found, binding");
            bind(auto, null);
        }

        private static function cls(name:String):Class {
            try { return getDefinitionByName(name) as Class; } catch (e:Error) { return null; }
        }
        private static function cls2(a:String, b:String):Class {
            var c:Class = cls(a);
            return c ? c : cls(b);
        }
        // 命令类在 NinjaPlugin 的 ApplicationDomain 里：先从宿主显示对象的 loaderInfo 取域，再取定义
        private static function clsFrom(names:Array):Class {
            for each (var n:String in names) {
                try { var c:Class = getDefinitionByName(n) as Class; if (c) return c; } catch (e:Error) {}
            }
            var domain:Object = null;
            try { domain = host.loaderInfo.applicationDomain; } catch (e2:Error) {}
            if (domain) {
                for each (var m:String in names) {
                    var alt:String = m.replace(/\.([A-Za-z0-9_]+)$/, "::$1");
                    try { var c2:Object = domain.getDefinition(m); if (c2) return c2 as Class; } catch (e3:Error) {}
                    try { var c3:Object = domain.getDefinition(alt); if (c3) return c3 as Class; } catch (e4:Error) {}
                }
            }
            return null;
        }

        private static function sprite():Sprite { return new (cls("flash.display.Sprite"))() as Sprite; }

        private static function stageName(s:int):String {
            if (s <= 0) return "绿";
            var i:int = 0;
            for (var k:int = 1; k < BASES.length; k++) if (s >= BASES[k]) i = k;
            var n:int = s - BASES[i];
            return n === 0 ? NAMES[i] : NAMES[i] + "+" + n;
        }

        // ------------------------------------------------------------ 挂入口
        public static function bind(anchor:Object, from:Object):void {
            try {
                if (owner !== from || (entry && entry.parent !== anchor.parent)) {
                    if (entry) detach(null);
                    owner = from;
                }
                host = anchor;
                if (!anchor.visible) {
                    if (entry) entry.visible = false;
                    close(null);
                    return;
                }
                if (!entry) {
                    entry = sprite();
                    entry.graphics.lineStyle(2, 0xd8af5d);
                    entry.graphics.beginFill(0x753b1c);
                    entry.graphics.drawRoundRect(0, 0, 104, 30, 8);
                    entry.graphics.endFill();
                    var lb:TextField = new TextField();
                    lb.defaultTextFormat = new TextFormat("_sans", 15, 0xffedb2, true, null, null, null, null, "center");
                    lb.text = TITLE;
                    lb.width = 104; lb.height = 24; lb.y = 4; lb.mouseEnabled = false;
                    entry.addChild(lb);
                    entry.buttonMode = true;
                    entry.addEventListener(MouseEvent.CLICK, open);
                    entry.addEventListener(Event.REMOVED_FROM_STAGE, detach);
                    anchor.parent.addChild(entry);
                    log("entry added");
                }
                entry.width = anchor.width;
                entry.height = anchor.height;
                entry.x = anchor.x;
                entry.y = anchor.y + anchor.height + 6;
                entry.visible = true;
            } catch (e:Error) { log("bind failed " + e.message); }
        }

        private static function detach(event:Event):void {
            close(null);
            var b:Object = event ? event.currentTarget : entry;
            if (!b) return;
            try {
                b.removeEventListener(Event.REMOVED_FROM_STAGE, detach);
                b.removeEventListener(MouseEvent.CLICK, open);
                if (b.parent) b.parent.removeChild(b);
                b.dispose();
            } catch (e:Error) {}
            if (entry === b) { owner = null; entry = null; }
        }

        // ------------------------------------------------------------ 弹窗
        private static function maxCount():int { return matches ? matches.length : 0; }

        private static function numberInput(parent:Sprite, x:int, y:int, w:int, h:int):TextField {
            var f:TextField = new TextField();
            f.type = TextFieldType.INPUT;
            f.border = true;
            f.background = true;
            f.backgroundColor = 0x0E2130;
            f.borderColor = 0x8B805E;
            f.defaultTextFormat = new TextFormat("_sans", 14, 0xF8EFDA, false, null, null, null, null, "center");
            f.restrict = "0-9";
            f.maxChars = 3;
            f.selectable = true;
            f.x = x; f.y = y; f.width = w; f.height = h;
            parent.addChild(f);
            f.addEventListener(FocusEvent.FOCUS_IN, function(e:Event):void {
                try { (f.stage as Stage).focus = f; } catch (er:Error) {}
            });
            f.addEventListener(KeyboardEvent.KEY_UP, function(e:KeyboardEvent):void {
                var raw:String = String(f.text).replace(/[^0-9]/g, "");
                var v:int = raw === "" ? 0 : int(raw);
                count = v <= 0 ? 0 : Math.min(maxCount(), v);
                status.text = "符合条件 " + maxCount() + " 名 · 本次处理 " + (count === 0 ? "全部" : count) + " · 目标 " + stageName(target);
                (runButton.getChildAt(0) as TextField).text = running ? "停止" : "一键觉醒";
            });
            return f;
        }

        private static function text(parent:Sprite, value:String, x:int, y:int, w:int, h:int, size:int = 14):TextField {
            var f:TextField = new TextField();
            f.defaultTextFormat = new TextFormat("_sans", size, 0xF8EFDA);
            f.selectable = false;
            f.mouseEnabled = false;
            f.x = x; f.y = y; f.width = w; f.height = h;
            f.text = value;
            parent.addChild(f);
            return f;
        }

        private static function button(label:String, x:int, y:int, w:int, h:int, click:Function):Sprite {
            var c:Sprite = sprite();
            c.x = x; c.y = y;
            c.graphics.lineStyle(1, 0x8B805E);
            c.graphics.beginFill(0x194B69);
            c.graphics.drawRoundRect(0, 0, w, h, 6, 6);
            c.graphics.endFill();
            text(c, label, 8, (h - 20) / 2, w - 12, 20);
            c.mouseChildren = false;
            c.buttonMode = true;
            c.addEventListener(MouseEvent.CLICK, click);
            return c;
        }

        private static function open(event:MouseEvent):void {
            if (overlay || !entry.stage) return;
            try {
                overlay = sprite(); pane = sprite(); overlay.addChild(pane);
                pane.graphics.lineStyle(1, 0xBDA678);
                pane.graphics.beginFill(0x13283D);
                pane.graphics.drawRoundRect(0, 0, 500, 380, 12, 12);
                pane.graphics.endFill();
                text(pane, TITLE, 18, 12, 320, 26, 19);
                pane.addChild(button("关闭", 425, 12, 54, 26, close));

                text(pane, "数量", 18, 50, 40, 22);
                pane.addChild(button("-", 60, 47, 26, 26, function(e:MouseEvent):void { count = Math.max(1, Math.min(maxCount(), count - 1)); refresh(); }));
                countField = numberInput(pane, 90, 47, 60, 26);
                pane.addChild(button("+", 152, 47, 26, 26, function(e:MouseEvent):void { count = Math.min(maxCount(), Math.max(1, count + 1)); refresh(); }));

                text(pane, "目标", 200, 50, 40, 22);
                pane.addChild(button("-", 242, 47, 26, 26, function(e:MouseEvent):void { target = Math.max(0, target - 1); refresh(); }));
                targetField = text(pane, stageName(target), 272, 50, 70, 22);
                pane.addChild(button("+", 344, 47, 26, 26, function(e:MouseEvent):void { target = Math.min(22, target + 1); refresh(); }));

                list = text(pane, "", 18, 86, 458, 214);
                list.multiline = true;
                status = text(pane, "", 18, 304, 460, 22);
                prevButton = button("上一页", 18, 336, 67, 26, changePage); pane.addChild(prevButton);
                nextButton = button("下一页", 92, 336, 67, 26, changePage); pane.addChild(nextButton);
                runButton = button("一键觉醒", 340, 336, 139, 26, toggle); pane.addChild(runButton);

                entry.stage.addChild(overlay);
                entry.stage.addEventListener(Event.RESIZE, resize);
                resize(null);
                load();
            } catch (e:Error) { close(null); }
        }

        private static function resize(event:Event):void {
            var st:Object = overlay.stage;
            overlay.graphics.clear();
            overlay.graphics.beginFill(0, 0.52);
            overlay.graphics.drawRect(0, 0, st.stageWidth, st.stageHeight);
            overlay.graphics.endFill();
            var s:Number = Math.min(1, st.stageWidth / 520, st.stageHeight / 400);
            pane.scaleX = pane.scaleY = s;
            pane.x = (st.stageWidth - 500 * s) / 2;
            pane.y = (st.stageHeight - 380 * s) / 2;
        }

        private static function close(event:MouseEvent):void {
            running = false;
            runId++;
            cancelTimers();
            cancelPending();
            stopMessage = null;
            if (overlay) {
                try {
                    if (overlay.stage) overlay.stage.removeEventListener(Event.RESIZE, resize);
                    if (overlay.parent) overlay.parent.removeChild(overlay);
                } catch (e:Error) {}
            }
            overlay = null; pane = null; list = null; status = null;
            runButton = null; prevButton = null; nextButton = null;
            countField = null; targetField = null; matches = []; runItems = [];
        }

        // ------------------------------------------------------------ 数据
        private static function model():Object {
            try {
                var app:Class = cls("base.ApplicationData");
                return app["singleton"]["getModel"]("ninja");
            } catch (e:Error) { return null; }
        }

        private static function lvOf(n:Object):int {
            try { return int(n["levelUpgrade"]); } catch (e:Error) { return -1; }
        }

        private static function fieldsOf(o:Object):String {
            var out:Array = [];
            try {
                var dt:XML = describeType(o);
                for each (var v:XML in dt..variable) {
                    var nm:String = String(v.@name);
                    var val:Object = null;
                    try { val = o[nm]; } catch (e:Error) {}
                    if (val === null || val === undefined) continue;
                    if (typeof val === "object") continue;
                    out.push(nm + "=" + val);
                }
            } catch (e2:Error) {}
            return out.join(" ");
        }

        // 觉醒阶段优先取 ninja.awaken 对象，取不到再退回 levelUpgrade
        private static function stageOf(n:Object):int {
            var a:Object = null;
            try { a = n["awaken"]; } catch (e:Error) {}
            if (a) {
                for each (var k:String in ["level", "awakeLevel", "awakenLevel", "stage", "value", "lv"]) {
                    try {
                        var v:Object = a[k];
                        if (v !== null && v !== undefined) return int(v);
                    } catch (e2:Error) {}
                }
                if (!awakenLogged) { awakenLogged = true; log("awaken fields: " + fieldsOf(a)); }
            }
            return lvOf(n);
        }

        private static function byId(id:Object):Object {
            var m:Object = model();
            if (!m) return null;
            var d:Object = null;
            try { d = m["allNinjaInfo"]; } catch (e:Error) {}
            if (!d) return null;
            try { return d[id]; } catch (e2:Error) { return null; }
        }

        private static function load():void {
            matches = []; page = 0;
            var m:Object = model();
            if (!m) { status.text = "忍者数据尚未加载"; draw(); return; }
            var d:Object = null;
            try { d = m["allNinjaInfo"]; } catch (e:Error) {}
            if (!d) { status.text = "忍者数据尚未加载"; draw(); return; }
            var all:Array = [];
            for (var k:Object in d) {
                var n:Object = null;
                try { n = d[k]; } catch (e2:Error) {}
                if (!n) continue;
                if (n["hasNinja"] !== true) continue;
                if (n["isOtherPlayer"] === true) continue;
                if (n["isPackage"] === true) continue;
                if (stageOf(n) < 0) continue;
                if (stageOf(n) >= target) continue;
                all.push(n);
            }
            all.sort(function(a:Object, b:Object):int { return stageOf(a) - stageOf(b); });
            matches = all;
            if (count > all.length) count = all.length;
            status.text = all.length
                ? ("符合条件 " + all.length + " 名 · 本次处理 " + (count === 0 ? "全部" : count) + " · 目标 " + stageName(target))
                : ("没有低于 " + stageName(target) + " 的已拥有忍者");
            draw();
        }

        private static function refresh():void {
            if (countField) countField.text = (count === 0 ? "" : String(count));
            if (targetField) targetField.text = stageName(target);
            if (!running) load();
        }

        private static function changePage(event:MouseEvent):void {
            var next:int = page + (event.currentTarget === prevButton ? -1 : 1);
            if (next >= 0 && next * PAGE_SIZE < matches.length) { page = next; draw(); }
        }

        private static function draw():void {
            if (!list) return;
            var lines:Array = [];
            for (var i:int = page * PAGE_SIZE; i < Math.min(matches.length, (page + 1) * PAGE_SIZE); i++) {
                var n:Object = matches[i];
                var name:String = "忍者 " + n["id"];
                try { if (n["cfg"] && n["cfg"]["name"]) name = String(n["cfg"]["name"]); } catch (e:Error) {}
                lines.push((i + 1) + ".  " + name + "　Lv " + n["level"] + "　" + stageName(stageOf(n)));
            }
            list.text = lines.join("\n");
            prevButton.alpha = page > 0 ? 1 : 0.45;
            nextButton.alpha = (page + 1) * PAGE_SIZE < matches.length ? 1 : 0.45;
            runButton.alpha = matches.length ? 1 : 0.45;
            var t:TextField = runButton.getChildAt(0) as TextField;
            if (t) t.text = running ? "停止" : "一键觉醒";
        }

        // ------------------------------------------------------------ 执行
        private static function toggle(event:MouseEvent):void {
            if (running) { stopRun("已停止"); return; }
            if (pending) { status.text = "上一条觉醒请求尚未结束，请稍候"; return; }
            load();                       // 开跑前按目标重建一次列表
            if (!matches.length) return;
            runItems = (count > 0 && matches.length > count) ? matches.slice(0, count) : matches.slice();
            runId++;
            running = true; index = 0; attempts = 0; handled = 0; stopMessage = null;
            draw();
            nextNinja();
        }

        private static function stopRun(message:String):void {
            running = false;
            runId++;                      // 让排队中的回调全部失效
            cancelTimers();
            if (pending) {
                // 已发出的请求无法撤回，等它自己回来；这期间不允许重新开始
                stopMessage = message;
                if (overlay && status) { status.text = message + "，等待本次请求结束…"; draw(); }
                return;
            }
            if (overlay && status) { status.text = message; draw(); }
        }

        private static function cancelTimers():void {
            if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
            if (cmdTimer) { clearTimeout(cmdTimer); cmdTimer = 0; }
        }

        private static function cancelPending():void {
            if (pending && done != null) {
                try {
                    pending.removeEventListener("finish", done);
                    pending.removeEventListener("faild", done);
                } catch (e:Error) {}
            }
            pending = null; done = null;
            if (cmdTimer) { clearTimeout(cmdTimer); cmdTimer = 0; }
        }

        private static function issue(command:Object, callback:Function):void {
            pending = command;
            cmdTimer = setTimeout(function():void {
                if (pending !== command) return;
                cmdTimer = 0;
                cancelPending();
                if (running) callback(false);
            }, 10000);
            done = function(event:Event):void {
                try {
                    command.removeEventListener("finish", done);
                    command.removeEventListener("faild", done);
                } catch (e:Error) {}
                if (cmdTimer) { clearTimeout(cmdTimer); cmdTimer = 0; }
                pending = null; done = null;
                if (!running) {
                    if (overlay && status && stopMessage !== null) { status.text = stopMessage; stopMessage = null; draw(); }
                    return;
                }
                var ok:Boolean = (event.type == "finish");
                try {
                    if (!ok ||
                        (("ecode" in command) && int(command.ecode) != 0) ||
                        (("errorCode" in command) && int(command.errorCode) != 0)) ok = false;
                } catch (e2:Error) { ok = false; }
                callback(ok);
            };
            command.addEventListener("finish", done);
            command.addEventListener("faild", done);
            try { command.call(); }
            catch (e3:Error) {
                try { command.removeEventListener("finish", done); command.removeEventListener("faild", done); } catch (e4:Error) {}
                cancelPending();
                if (running) callback(false);
            }
        }

        private static function scheduleNext(delay:int):void {
            if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
            var myRun:int = runId;
            nextTimer = setTimeout(function():void {
                nextTimer = 0;
                if (myRun !== runId || !running) return;
                nextNinja();
            }, delay);
        }

        private static function nextNinja():void {
            if (!overlay || !running) return;
            if (index >= runItems.length) { finish("完成 · 处理 " + handled + " 名忍者"); return; }

            var n:Object = runItems[index];
            var cur:int = stageOf(n);
            if (cur < 0) { index++; attempts = 0; handled++; scheduleNext(0); return; }
            if (cur >= target) { index++; attempts = 0; handled++; scheduleNext(0); return; }
            if (attempts >= 3) {
                attempts = 0; index++; handled++;
                status.text = "跳过（材料不足或已到顶）";
                log("skip id=" + n["id"] + " at " + stageName(cur));
                scheduleNext(120);
                return;
            }
            status.text = "觉醒 " + (index + 1) + "/" + runItems.length + " · " + stageName(cur) + " → " + stageName(target);

            var cmd:Object = null;
            var c:Class = clsFrom(["ninja.command.AwakenNinjaCommand",
                "com.tencent.morefun.naruto.plugin.ninja.command.AwakenNinjaCommand"]);
            if (!c) { finish("找不到 AwakenNinjaCommand"); log("cmd class not found"); return; }
            try { cmd = new c(); } catch (e:Error) {
                try { cmd = new c(n["sequence"]); } catch (e2:Error) {}
            }
            if (!cmd) { finish("命令构造失败"); return; }
            try {
                cmd.seq = n["sequence"];
                cmd.awakeNinjaNum = 1;
                cmd.autoAwakenFlag = false;
            } catch (e3:Error) {}
            issue(cmd, function(ok:Boolean):void {
                if (!running) return;
                if (!ok) { attempts++; scheduleNext(250); return; }
                // 成功：等模型把新等级写回来再决定下一步，避免重复发命令
                waitForLevel(index, n["id"], cur, 0);
            });
        }

        private static function waitForLevel(slot:int, id:Object, before:int, tries:int):void {
            if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
            var myRun:int = runId;
            nextTimer = setTimeout(function():void {
                nextTimer = 0;
                if (myRun !== runId || !running) return;
                var fresh:Object = byId(id);
                if (fresh && slot < runItems.length) runItems[slot] = fresh;   // 用刷新后的记录替换旧引用
                var after:int = fresh ? stageOf(fresh) : before;
                if (after > before) { attempts = 0; scheduleNext(120); return; }
                if (tries < 10) { waitForLevel(slot, id, before, tries + 1); return; }
                attempts++;      // 命令成功了但等级没变：按失败计一次
                scheduleNext(120);
            }, 200);
        }

        private static function finish(message:String):void {
            running = false;
            runId++;
            cancelTimers();
            stopMessage = null;
            if (overlay && status) { status.text = message; draw(); }
        }
    }
}
