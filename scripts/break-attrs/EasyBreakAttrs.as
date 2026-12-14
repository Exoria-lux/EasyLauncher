package {
    import flash.display.DisplayObject;
    import flash.display.Sprite;
    import flash.external.ExternalInterface;
    import flash.filters.GlowFilter;
    import flash.geom.Point;
    import flash.text.TextField;
    import flash.text.TextFormat;
    import flash.utils.Dictionary;
    import flash.utils.getDefinitionByName;
    import flash.utils.getQualifiedClassName;
    import flash.utils.setInterval;

    // 在「突破属性」页右侧「拥有的忍者」列表里，为每张已突破卡片补一行：
    //   [先攻+38] [14/20]
    //   左边绿色小字是先攻加成，右边白/青大字是现突破等级/上限。
    //
    // 位置在卡片立绘右下（忍者名的右侧、底部「升星碎片」进度条的上方），
    // 不覆盖星星、Lv、忍者名和底部碎片进度条。
    //
    // 数据来源：
    //   当前等级 = secondAwakenItemInfos 中各技能 ninjutsuLevel 之和
    //   上限     = UpgradeStarAttributeCFG 的 attrTupoLevel
    //   先攻     = 同一份配置里名为「先攻」的突破属性，按当前等级取值
    public class EasyBreakAttrs {
        private static const BUILD:String = "break-cards-6";
        private static const LINE_W:Number = 88;
        private static const LEVEL_W:Number = 42;
        private static const ATK_W:Number = 42;
        private static const GAP:Number = 4;
        private static const FONT_LEVEL:int = 13;
        private static const FONT_ATK:int = 9;
        private static const COLOR_LEVEL:uint = 0xE8F8FF;
        private static const COLOR_ATK:uint = 0x9CFFC0;
        private static const LINE_TOP_MIN:Number = 60;

        private static var enabled:Boolean = true;
        private static var states:Dictionary = new Dictionary(true);
        private static var levelFields:Dictionary = new Dictionary(true);
        private static var atkFields:Dictionary = new Dictionary(true);
        private static var dict:Object = null;
        private static var dictTries:int = 0;
        private static var dictErrors:int = 0;
        private static var dictNextAt:int = 0;
        private static var ticks:int = 0;
        private static var breakPage:Boolean = false;
        private static var cardCount:int = 0;
        private static var cardErrors:int = 0;
        private static var levelText:String = "";
        private static var atkText:String = "";
        private static var callbacksReady:Boolean = false;

        public static function install():void {
            try {
                registerCallbacks();
                setInterval(tick, 700);
                log("installed " + BUILD);
            } catch (error:Error) {}
        }

        // 由这个 ABC 自己注册回调（不再依赖 visibility.abc 里的中转），
        // 启动器用 movie.easyBreakAttrs(是否开启) 控制显示。
        private static function registerCallbacks():void {
            if (callbacksReady) return;
            try {
                if (!ExternalInterface.available) return;
                ExternalInterface.addCallback("easyBreakAttrs", setEnabled);
                ExternalInterface.addCallback("easyBreakAttrsStatus", status);
                callbacksReady = true;
                log("callbacks ready");
            } catch (error:Error) {}
        }

        public static function setEnabled(value:Boolean):Boolean {
            enabled = value;
            if (!value) clearAll();
            return true;
        }

        public static function status():String {
            return "build=" + BUILD + "; cards=" + cardCount + "; dict=" + (dict ? "yes" : "no") +
                "; level=" + levelText + "; atk=" + atkText + "; enabled=" + (enabled ? 1 : 0);
        }

        private static function log(msg:String):void {
            try { ExternalInterface.call("console.log", "[EasyBreakAttrs] " + msg); } catch (error:Error) {}
        }

        // 封闭类上不存在的属性用 obj[key] 取会抛 #1069，统一吞掉。
        private static function get(o:Object, key:String):Object {
            if (o == null) return null;
            try { return o[key]; } catch (error:Error) { return null; }
        }

        private static function cls(name:String):Class {
            try { return getDefinitionByName(name) as Class; } catch (error:Error) { return null; }
        }

        private static function qualified(o:Object):String {
            try { return getQualifiedClassName(o); } catch (error:Error) { return ""; }
        }

        private static function stageRoot():DisplayObject {
            var lm:Class = cls("com.tencent.morefun.naruto.plugin.ui.layer.LayerManager");
            if (!lm) lm = cls("ui.layer.LayerManager");
            if (!lm) return null;
            var s:Object = get(lm, "singleton");
            return s ? (get(s, "stage") as DisplayObject) : null;
        }

        private static function collect(root:Object, out:Array, test:Function):void {
            var stack:Array = [root];
            var seen:int = 0;
            while (stack.length && seen++ < 9000) {
                var node:Object = stack.pop();
                if (node) {
                    if (test(node)) out.push(node);
                    var n:int = 0;
                    try { n = int(node.numChildren); } catch (error:Error) { n = 0; }
                    for (var i:int = 0; i < n; i++) {
                        try { stack.push(node.getChildAt(i)); } catch (error2:Error) {}
                    }
                }
            }
        }

        private static function hasKeys(source:Object):Boolean {
            if (!source) return false;
            try { for (var key:Object in source) return true; } catch (error:Error) {}
            return false;
        }

        // 统一转成 String 键，兼容配置里 ninjaId 是 int 还是 String。
        private static function normalizeDict(source:Object):Object {
            var d:Object = {};
            if (!source) return d;
            try {
                for (var key:Object in source) {
                    var info:Object = source[key];
                    if (!info) continue;
                    d[String(key)] = info;
                    var nid:Object = get(info, "ninjaId");
                    if (nid != null) d[String(nid)] = info;
                }
            } catch (error:Error) {}
            return d;
        }

        private static function ensureDict():void {
            if (dict) return;
            if (ticks < dictNextAt) return;
            var st:DisplayObject = stageRoot();
            if (!st) return;
            var views:Array = [];
            collect(st, views, function(o:Object):Boolean {
                return qualified(o).indexOf("::TuPoView") >= 0;
            });
            for (var i:int = 0; i < views.length; i++) {
                var d:Object = get(views[i], "_dictAttrInfo");
                if (d) {
                    var normalized:Object = normalizeDict(d);
                    if (hasKeys(normalized)) { dict = normalized; return; }
                }
            }
            loadDict();
            if (!dict) dictNextAt = ticks + Math.min(600, 20 * Math.max(1, dictTries));
        }

        // 按 TuPoView/StarUpgradePanelView 的同一套流程解析突破配置（反射，避免编译期依赖核心类）。
        private static function loadDict():void {
            dictTries++;
            try {
                var facade:Class = cls("com.tencent.morefun.framework.apf.core.facade.Facade");
                var pluginDef:Class = cls("def.PluginDef");
                var libs:Class = cls("cfgData.CFGDataLibs");
                var enums:Class = cls("cfgData.CFGDataEnum");
                var infoCls:Class = cls("com.tencent.morefun.naruto.plugin.ninja.model.data.UpgradeStarAttributeInfo");
                if (!facade || !pluginDef || !libs || !enums || !infoCls) {
                    if (dictErrors++ < 3) log("loadDict missing class");
                    return;
                }

                var inst:Object = facade["getInstance"]();
                var pm:Object = inst["getPluginManager"]();
                var res:Object = pm["getPluginResource"](pluginDef["NINJA"]);
                var ba:Object = get(res, "plugin.ninja.UpgradeStarAttributeCFG");
                if (!ba) {
                    if (dictErrors++ < 3) log("loadDict no cfg");
                    return;
                }
                var parsed:Object = libs["parseData"](ba, enums["ENUM_UpgradeStarAttributeCFG"]);
                if (!parsed) {
                    if (dictErrors++ < 3) log("loadDict parse null");
                    return;
                }

                var d:Object = {};
                var n:int = 0;
                for each (var entry:Object in parsed) {
                    try {
                        var info:Object = new infoCls();
                        info["parse"](entry);
                        var nid:Object = get(info, "ninjaId");
                        if (nid != null) { d[String(nid)] = info; n++; }
                    } catch (entryError:Error) {}
                }
                if (n == 0) {
                    if (dictErrors++ < 3) log("loadDict 0 entries");
                    return;
                }
                dict = d;
                log("dict loaded=" + n);
            } catch (error:Error) {
                if (dictErrors++ < 3) log("loadDict err=" + error.toString());
            }
        }

        private static function keyCandidates(ninjaInfo:Object):Array {
            var keys:Array = [];
            var up:Object = get(ninjaInfo, "starUpgradeInfo");
            if (up) {
                var details:Object = get(up, "starLevelDetailInfos");
                if (details) {
                    try {
                        for (var i:int = 0; i < int(details.length); i++) {
                            var item:Object = details[i];
                            if (!item) continue;
                            var did:Object = get(item, "ninjaId");
                            if (did != null) keys.push(String(did));
                        }
                    } catch (error:Error) {}
                }
                var uid:Object = get(up, "ninjaId");
                if (uid != null) keys.push(String(uid));
            }
            var nid:Object = get(ninjaInfo, "ninjaId");
            if (nid != null) keys.push(String(nid));
            var unique:Array = [];
            for (var j:int = 0; j < keys.length; j++) {
                var found:Boolean = false;
                for (var k:int = 0; k < unique.length; k++) if (unique[k] == keys[j]) { found = true; break; }
                if (!found) unique.push(keys[j]);
            }
            return unique;
        }

        private static function attrInfoOf(ninjaInfo:Object):Object {
            if (!dict) return null;
            var keys:Array = keyCandidates(ninjaInfo);
            for (var i:int = 0; i < keys.length; i++) {
                var info:Object = dict[keys[i]];
                if (info) return info;
            }
            return null;
        }

        private static function currentLevel(ninjaInfo:Object):int {
            var infos:Object = get(ninjaInfo, "secondAwakenItemInfos");
            if (!infos) return 0;
            var sc:Class = cls("skill.config.SkillConfig");
            var inst:Object = sc ? get(sc, "instance") : null;
            var total:int = 0;
            try {
                for each (var it:Object in infos) {
                    if (!it) continue;
                    var lv:int = 0;
                    try { lv = int(get(it, "ninjutsuLevel")); } catch (error:Error) { lv = 0; }
                    if (lv == 0 && inst) {
                        try {
                            var sk:Object = inst["getSkill"](get(it, "curSkillId"));
                            if (sk) lv = int(get(sk, "ninjutsuLevel"));
                        } catch (error2:Error) {}
                    }
                    total += lv;
                }
            } catch (error3:Error) {}
            if (total == 0) total = int(get(ninjaInfo, "secondAwakenLevel"));
            return total;
        }

        // 取「先攻」这一项在当前突破等级下的累计加成。
        private static function firstAttack(attrInfo:Object, level:int):String {
            if (!attrInfo) return "";
            var types:Object = get(attrInfo, "attrTupoType");
            var n:int = 0;
            try { n = types ? int(types.length) : 0; } catch (error:Error) { n = 0; }
            for (var i:int = 0; i < n; i++) {
                var nm:String = "";
                try { nm = String(attrInfo["getAttrTupoName"](i)); } catch (error2:Error) { nm = ""; }
                if (nm.indexOf("先攻") < 0) continue;
                var raw:String = "";
                try { raw = String(attrInfo["getAttrTupoValue"](level, i)); } catch (error3:Error) { raw = ""; }
                return normalizeValue(raw);
            }
            return "";
        }

        private static function normalizeValue(raw:String):String {
            if (raw == null) return "";
            var value:String = raw.replace(/^\s+|\s+$/g, "");
            if (value == "" || value == "null" || value == "undefined" || value == "NaN") return "";
            if (value.charAt(0) == "+") value = value.substr(1);
            if (/^-?\d+\.0+$/.test(value)) value = String(int(Number(value)));
            return value;
        }

        private static function clearAll():void {
            var keys:Array = [];
            for (var k:Object in states) keys.push(k);
            for (var i:int = 0; i < keys.length; i++) {
                var badge:Sprite = states[keys[i]];
                if (badge && badge.parent) badge.parent.removeChild(badge);
            }
            states = new Dictionary(true);
            levelFields = new Dictionary(true);
            atkFields = new Dictionary(true);
            cardCount = 0;
            levelText = "";
            atkText = "";
        }

        private static function removeBadge(card:Object):void {
            var badge:Sprite = states[card] as Sprite;
            if (badge && badge.parent) badge.parent.removeChild(badge);
            if (badge) {
                delete levelFields[badge];
                delete atkFields[badge];
            }
            delete states[card];
        }

        private static function tick():void {
            registerCallbacks();
            if (!enabled) return;
            ticks++;
            var st:DisplayObject = stageRoot();
            if (!st) {
                if (ticks % 15 == 0) log("waiting stage");
                return;
            }

            // 只在「突破属性」页显示；技能突破、觉醒、升星等页面共用同一个列表。
            if (!onBreakPage(st)) {
                if (breakPage) {
                    breakPage = false;
                    clearAll();
                    log("leave break page");
                }
                return;
            }
            if (!breakPage) {
                breakPage = true;
                log("enter break page");
            }
            ensureDict();

            var cards:Array = [];
            collect(st, cards, function(o:Object):Boolean {
                return qualified(o).indexOf("StrengthenNinjaItemRender") >= 0;
            });
            cardCount = cards.length;

            var alive:Dictionary = new Dictionary(true);
            levelText = "";
            atkText = "";
            for (var i:int = 0; i < cards.length; i++) {
                var card:Object = cards[i];
                alive[card] = true;
                try {
                    processCard(card);
                } catch (cardError:Error) {
                    if (cardErrors++ < 3) log("card err=" + cardError.toString());
                }
            }

            for (var old:Object in states) {
                if (!alive[old]) removeBadge(old);
            }

            if (ticks % 12 == 0) {
                log("cards=" + cardCount + " dict=" + (dict ? "yes" : "no") + " level=" + levelText + " atk=" + atkText);
            }
        }

        // 页面中间的「突破等级」标题只有「突破属性」页有；其他页面共用同一个列表。
        private static function onBreakPage(st:DisplayObject):Boolean {
            var fields:Array = [];
            collect(st, fields, function(o:Object):Boolean {
                return o is TextField;
            });
            var titleFound:Boolean = false;
            for (var i:int = 0; i < fields.length; i++) {
                var field:TextField = fields[i] as TextField;
                if (!field) continue;
                var value:String = field.text;
                if (value == null || value.indexOf("突破等级") < 0) continue;
                titleFound = true;
                if (visibleChain(field, st)) return true;
            }
            if (titleFound) return false;
            // 标题不是 TextField 时，用突破页自身视图兜底。
            var views:Array = [];
            collect(st, views, function(o:Object):Boolean {
                return qualified(o).indexOf("::TuPoView") >= 0;
            });
            for (var j:int = 0; j < views.length; j++) {
                if (visibleChain(views[j], st)) return true;
            }
            return false;
        }

        private static function visibleChain(o:Object, root:DisplayObject):Boolean {
            var node:DisplayObject = o as DisplayObject;
            while (node) {
                try { if (!node.visible) return false; } catch (error:Error) { return false; }
                if (node == root) return true;
                try { node = node.parent; } catch (error2:Error) { return false; }
            }
            return false;
        }

        private static function processCard(card:Object):void {
            var data:Object = get(card, "data");
            var ninjaInfo:Object = data ? get(data, "ninjaInfo") : null;
            var infos:Object = ninjaInfo ? get(ninjaInfo, "secondAwakenItemInfos") : null;
            var count:int = 0;
            try { count = infos ? int(infos.length) : 0; } catch (error:Error) { count = 0; }
            if (!infos || count == 0) {
                removeBadge(card);
                return;
            }

            var curr:int = currentLevel(ninjaInfo);
            var attrInfo:Object = attrInfoOf(ninjaInfo);
            var max:int = 0;
            if (attrInfo) {
                try { max = int(get(attrInfo, "attrTupoLevel")); } catch (error2:Error) { max = 0; }
            }
            if (max > 0 && curr > max) curr = max;

            var level:String = String(curr);
            if (max > 0) level += "/" + String(max);
            var bonus:String = firstAttack(attrInfo, curr);
            var atk:String = "";
            if (bonus != "") atk = bonus.charAt(0) == "-" ? ("先攻" + bonus) : ("先攻+" + bonus);

            updateBadge(card, level, atk);
            if (levelText == "") {
                levelText = level;
                atkText = atk;
            }
        }

        private static function ensureBadge(card:Object):Sprite {
            var badge:Sprite = states[card] as Sprite;
            if (badge) return badge;

            badge = new Sprite();
            badge.name = "easyBreakInfo";
            badge.mouseEnabled = false;
            badge.mouseChildren = false;

            var lv:TextField = makeField(ATK_W + GAP, 0, LEVEL_W, FONT_LEVEL, COLOR_LEVEL);
            var atk:TextField = makeField(0, 4, ATK_W, FONT_ATK, COLOR_ATK);
            badge.addChild(atk);
            badge.addChild(lv);
            levelFields[badge] = lv;
            atkFields[badge] = atk;
            card.addChild(badge);
            states[card] = badge;
            return badge;
        }

        private static function updateBadge(card:Object, level:String, atk:String):void {
            var badge:Sprite = ensureBadge(card);
            var lv:TextField = levelFields[badge] as TextField;
            var atkField:TextField = atkFields[badge] as TextField;
            if (!lv || !atkField) return;

            if (lv.text != level) lv.text = level;
            if (atkField.text != atk) atkField.text = atk;
            atkField.visible = atk != "";
            lv.width = atk == "" ? LINE_W : LEVEL_W;
            lv.x = atk == "" ? 0 : (ATK_W + GAP);
            lv.y = 0;

            var cardW:Number = 174;
            var cardH:Number = 106;
            try { if (Number(card.width) > 40) cardW = Number(card.width); } catch (error:Error) {}
            try { if (Number(card.height) > 40) cardH = Number(card.height); } catch (error2:Error) {}

            // 底部是「升星碎片」进度条，只把它当排版参照，不读它的数字。
            // 这一行放在 Lv 下方、忍者名上方的空带里，尽量往右下角靠。
            var barY:Number = barAnchor(card);
            var y:Number = barY > 0 ? (barY - 18) : (cardH - 42);
            if (y < LINE_TOP_MIN) y = LINE_TOP_MIN;
            var x:Number = cardW - LINE_W - 3;
            if (badge.x != x) badge.x = x;
            if (badge.y != y) badge.y = y;
        }

        // 找卡片里带 "/" 的原生进度文字（升星碎片 x/y），只取它的纵坐标当锚点。
        private static function barAnchor(card:Object):Number {
            var fields:Array = [];
            collectFields(card, fields, 4);
            for (var i:int = 0; i < fields.length; i++) {
                var field:TextField = fields[i] as TextField;
                if (!field) continue;
                var value:String = field.text;
                if (value == null) continue;
                if (value.indexOf("/") < 0 && value.indexOf("／") < 0) continue;
                try {
                    var point:Point = field.localToGlobal(new Point(0, 0));
                    var local:Point = (card as DisplayObject).globalToLocal(point);
                    return local.y;
                } catch (error:Error) {}
            }
            return -1;
        }

        private static function collectFields(node:Object, out:Array, depth:int):void {
            if (!node || depth < 0) return;
            var n:int = 0;
            try { n = int(node.numChildren); } catch (error:Error) { n = 0; }
            for (var i:int = 0; i < n; i++) {
                var child:Object = null;
                try { child = node.getChildAt(i); } catch (error2:Error) { child = null; }
                if (!child) continue;
                try { if (String(child.name) == "easyBreakInfo") continue; } catch (e3:Error) {}
                if (child is TextField) out.push(child);
                else if (depth > 0) collectFields(child, out, depth - 1);
            }
        }

        // 格式必须先于文本赋值，否则已有文本会保留默认黑色格式。
        private static function makeField(x:Number, y:Number, width:Number, size:int, color:uint):TextField {
            var field:TextField = new TextField();
            field.x = x;
            field.y = y;
            field.width = width;
            field.height = size + 7;
            field.mouseEnabled = false;
            field.selectable = false;
            field.multiline = false;
            field.wordWrap = false;
            var fmt:TextFormat = new TextFormat("Arial", size, color, true);
            fmt.align = "right";
            field.defaultTextFormat = fmt;
            field.filters = [new GlowFilter(0x000000, 1, 4, 4, 10, 2)];
            return field;
        }
    }
}

// 作为 ABC 载入时立即启动；不依赖外部回调先触发一次。
EasyBreakAttrs.install();
