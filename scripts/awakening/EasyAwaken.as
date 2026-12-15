package {
    import flash.display.Sprite;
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
        private static var count:int = 1;
        private static var target:int = 9;
        private static var host:Object = null;
        private static var unconfirmed:Boolean = false;
        private static var allMode:Boolean = true;
        private static var allTab:Sprite;
        private static var targetTab:Sprite;
        private static var options:Sprite;
        private static var modeHint:TextField;
        private static var remaining:Object = {};
        private static var confirmedStages:Object = {};
        private static var handled:int = 0;
        private static var runItems:Array = [];
        private static var stageWarned:Boolean = false;
        private static var ticks:int = 0;
        private static var runId:int = 0;          // 每次启动/停止递增，旧回调按它失效
        private static var nextTimer:uint = 0;     // 下一次推进的定时器
        private static var cmdTimer:uint = 0;      // 单条命令的超时定时器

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
                if (running) return;
                var raw:String = String(f.text).replace(/[^0-9]/g, "");
                var v:int = raw === "" ? 0 : int(raw);
                count = Math.max(1, v);
                status.text = "符合条件 " + maxCount() + " 名 · 本次处理 " + count + " · 目标 " + stageName(target);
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

                allMode = true;
                remaining = {};
                allTab = button("全部可觉醒", 18, 46, 94, 26, chooseMode);
                targetTab = button("指定阶段", 118, 46, 86, 26, chooseMode);
                pane.addChild(allTab);
                pane.addChild(targetTab);
                modeHint = text(pane, "每人只升一级，消耗对应材料", 218, 49, 268, 22);
                options = sprite();
                options.x = 212; options.y = 46;
                pane.addChild(options);
                text(options, "数量", 0, 3, 34, 22);
                options.addChild(button("-", 34, 0, 24, 26, function(e:MouseEvent):void { count = Math.max(1, count - 1); refresh(); }));
                countField = numberInput(options, 61, 0, 40, 26);
                options.addChild(button("+", 104, 0, 24, 26, function(e:MouseEvent):void { count = Math.min(999, count + 1); refresh(); }));
                text(options, "目标", 137, 3, 34, 22);
                options.addChild(button("-", 171, 0, 24, 26, function(e:MouseEvent):void { target = Math.max(1, target - 1); refresh(); }));
                targetField = text(options, stageName(target), 199, 3, 44, 22);
                options.addChild(button("+", 246, 0, 24, 26, function(e:MouseEvent):void { target = Math.min(22, target + 1); refresh(); }));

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

        private static function chooseMode(event:MouseEvent):void {
            if (running || pending) return;
            allMode = event.currentTarget === allTab;
            refresh();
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
            cancelNext();
            if (overlay) {
                try {
                    if (overlay.stage) overlay.stage.removeEventListener(Event.RESIZE, resize);
                    if (overlay.parent) overlay.parent.removeChild(overlay);
                } catch (e:Error) {}
            }
            overlay = null; pane = null; list = null; status = null;
            runButton = null; prevButton = null; nextButton = null;
            allTab = null; targetTab = null; options = null; modeHint = null;
            countField = null; targetField = null; matches = []; runItems = [];
        }

        // ------------------------------------------------------------ 数据
        private static function model():Object {
            try {
                var app:Class = cls("base.ApplicationData");
                return app["singleton"]["getModel"]("ninja");
            } catch (e:Error) { return null; }
        }

        private static function stageOf(n:Object):int {
            try {
                var stage:Number = Number(n["levelUpgrade"]);
                if (n["levelUpgrade"] != null && stage >= 0 && stage == int(stage)) return int(stage);
            } catch (e:Error) {}
            return -1;
        }

        // Match AwakeNinjaItemRender's canWakeUp tag and the native button.
        // Return the inventory ceiling after one step, without reserving it yet.
        private static function eligible(n:Object, budget:Object):Object {
            try {
                if (!n || n.hasNinja !== true || ("isOtherPlayer" in n && n.isOtherPlayer === true) ||
                    ("isPackage" in n && n.isPackage === true) ||
                    n.id == null || n.sequence == null || n.level == null || n.levelUpgrade == null) return null;
                var a:Object = n.awaken;
                if (!a || a.need_level == null || a.max_awake_level == null ||
                    !(n.level >= a.need_level) || !(n.levelUpgrade >= 0 && n.levelUpgrade < a.max_awake_level)) return null;
                var items:Object = a.itemInfoList;
                if (!items || !(items.length > 0)) return null;
                var next:Object = {};
                for (var i:int = 0; i < items.length; i++) {
                    var item:Object = items[i];
                    if (!item || !(item.itemId > 0) || item.hasNum == null || !(item.needNum > 0)) return null;
                    var key:String = String(item.itemId);
                    var available:Number = Number(item.hasNum);
                    if (key in budget) available = Math.min(available, budget[key]);
                    if (key in next) available = Math.min(available, next[key]);
                    if (!(available >= item.needNum)) return null;
                    next[key] = available - item.needNum;
                }
                return next;
            } catch (e:Error) { return null; }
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
            var seen:Object = {};
            for (var k:Object in d) {
                var n:Object = null;
                try { n = d[k]; } catch (e2:Error) {}
                if (!eligible(n, remaining)) continue;
                var seq:String = String(n.sequence);
                var stage:int = stageOf(n);
                if (seq in seen || stage < 0 || (seq in confirmedStages && stage < confirmedStages[seq])) continue;
                if (!allMode && stage >= target) continue;
                seen[seq] = true;
                all.push(n);
            }
            all.sort(function(a:Object, b:Object):int { return stageOf(a) - stageOf(b); });
            matches = all;
            if (!allMode && all.length && count > all.length) count = all.length;
            countField.text = String(count);
            status.text = allMode
                ? ("当前可觉醒 " + all.length + " 名 · 每人一次，材料不足自动跳过")
                : ("当前可觉醒 " + all.length + " 名 · 本次最多 " + count + " 名 · 目标 " + stageName(target));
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
            allTab.alpha = allMode ? 1 : 0.55;
            targetTab.alpha = allMode ? 0.55 : 1;
            options.visible = !allMode;
            options.mouseChildren = !running;
            options.alpha = running ? 0.55 : 1;
            modeHint.visible = allMode;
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
            countField.type = running ? TextFieldType.DYNAMIC : TextFieldType.INPUT;
            runButton.alpha = matches.length ? 1 : 0.45;
            var t:TextField = runButton.getChildAt(0) as TextField;
            if (t) t.text = running ? "停止" : (allMode ? "全部觉醒一次" : "按目标觉醒");
        }

        // ------------------------------------------------------------ 执行
        private static function toggle(event:MouseEvent):void {
            if (running) { stopRun("已停止"); return; }
            if (pending) { status.text = "上一条觉醒请求尚未结束，请稍候"; return; }
            if (unconfirmed) { status.text = "上次觉醒结果未确认，请刷新游戏后核对"; return; }
            if (!allMode) count = int(countField.text);
            if (!allMode && count < 1) { status.text = "请填写至少 1 名忍者"; return; }
            load();                       // 开跑前按目标重建一次列表
            if (!matches.length) return;
            runItems = matches.slice(0, allMode ? matches.length : count).map(function(n:Object, i:int, arr:Array):Object {
                return {id:n.id, sequence:n.sequence, stage:stageOf(n)};
            });
            runId++;
            running = true; index = 0; handled = 0;
            draw();
            nextNinja();
        }

        private static function stopRun(message:String):void {
            running = false;
            runId++;                      // 让排队中的回调全部失效
            cancelNext();
            if (pending) {
                // 已发出的请求无法撤回，等它自己回来；这期间不允许重新开始
                if (overlay && status) { status.text = message + "，等待本次请求结束…"; draw(); }
                return;
            }
            if (overlay && status) { status.text = message; draw(); }
        }

        private static function cancelNext():void {
            if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
            // 已发出的请求仍须保留超时保护。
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
            unconfirmed = true;
            cmdTimer = setTimeout(function():void {
                if (pending !== command) return;
                cmdTimer = 0;
                cancelPending();
                finish("觉醒结果未确认，请刷新游戏后核对");
            }, 10000);
            done = function(event:Event):void {
                try {
                    command.removeEventListener("finish", done);
                    command.removeEventListener("faild", done);
                } catch (e:Error) {}
                if (cmdTimer) { clearTimeout(cmdTimer); cmdTimer = 0; }
                pending = null; done = null;
                if (!running) {
                    finish("已停止，请刷新游戏后核对本次觉醒");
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
                finish("觉醒结果未确认，请刷新游戏后核对");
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
            if (index >= runItems.length) {
                running = false;
                load();
                finish("本轮已结束 · 已检查 " + handled + " 名忍者"); return;
            }

            var n:Object = byId(runItems[index]["id"]);
            if (!n || n["sequence"] == null ||
                n["sequence"] != runItems[index]["sequence"]) {
                finish("忍者信息有变，请重新确认"); return;
            }
            var cur:int = stageOf(n);
            if (cur < 0) { finish("无法确认忍者等级"); return; }
            var seq:String = String(n.sequence);
            if (seq in confirmedStages && cur < confirmedStages[seq]) {
                finish("觉醒阶段尚未同步，请稍后核对"); return;
            }
            var afterCost:Object = eligible(n, remaining);
            if (!afterCost || (allMode ? cur != runItems[index].stage : cur >= target)) {
                index++; handled++; scheduleNext(0); return;
            }
            status.text = "觉醒 " + (index + 1) + "/" + runItems.length + " · " + stageName(cur) + " → " + stageName(allMode ? cur + 1 : target);

            var cmd:Object = null;
            var c:Class = clsFrom(["ninja.command.AwakenNinjaCommand",
                "com.tencent.morefun.naruto.plugin.ninja.command.AwakenNinjaCommand"]);
            if (!c) { finish("找不到 AwakenNinjaCommand"); log("cmd class not found"); return; }
            try { cmd = new c(n["sequence"]); } catch (e:Error) {
                try { cmd = new c(); } catch (e2:Error) {}
            }
            if (!cmd) { finish("命令构造失败"); return; }
            try {
                cmd.seq = n["sequence"];
                cmd.awakeNinjaNum = 1;
                cmd.autoAwakenFlag = false;
            } catch (e3:Error) { finish("觉醒参数设置失败"); return; }
            issue(cmd, function(ok:Boolean):void {
                if (!running) return;
                if (!ok) { finish("觉醒未成功，请刷新游戏后核对"); return; }
                // 成功：等模型把新等级写回来再决定下一步，避免重复发命令
                waitForLevel(index, n["id"], cur, 0, afterCost, cmd);
            });
        }

        private static function waitForLevel(slot:int, id:Object, before:int, tries:int, afterCost:Object, cmd:Object):void {
            if (nextTimer) { clearTimeout(nextTimer); nextTimer = 0; }
            var myRun:int = runId;
            nextTimer = setTimeout(function():void {
                nextTimer = 0;
                if (myRun !== runId || !running) return;
                var fresh:Object = byId(id);
                if (fresh && fresh["sequence"] != runItems[slot]["sequence"]) { finish("忍者信息有变，请刷新游戏后核对"); return; }
                var after:int = fresh ? stageOf(fresh) : before;
                // The native response may precede the roster update. Never send
                // another step for this ninja until the roster catches up.
                if (allMode && fresh && after == before) {
                    try {
                        var result:Object = cmd.ninja;
                        if (result && result.id == id && result.sequence == runItems[slot]["sequence"]) after = stageOf(result);
                    } catch (e:Error) {}
                }
                if (after == before + 1) {
                    for (var key:String in afterCost) remaining[key] = afterCost[key];
                    confirmedStages[String(runItems[slot].sequence)] = after;
                    unconfirmed = false;
                    if (allMode) { index++; handled++; }
                    scheduleNext(250); return;
                }
                if (tries < 10) { waitForLevel(slot, id, before, tries + 1, afterCost, cmd); return; }
                finish("觉醒等级未确认，请刷新游戏后核对");
            }, 200);
        }

        private static function finish(message:String):void {
            running = false;
            runId++;
            cancelNext();
            if (overlay && status) { status.text = message; draw(); }
        }
    }
}

EasyAwaken.install();
