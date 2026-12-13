package {
    import flash.external.ExternalInterface;
    import flash.utils.getDefinitionByName;

    public class EasyGvg {
        private static var ticket:String;
        private static var player:Object;
        private static var expires:Number;
        private static var info:Object;
        private static var pending:Boolean;
        private static var loadAfter:Number = 0;
        private static var enterAfter:Number = 0;

        public static function install():void {
            try { ExternalInterface.addCallback("easyGvg", run); } catch (error:Error) {}
        }
        private static function lookup(name:String):Class {
            return getDefinitionByName(name) as Class;
        }
        private static function view():String {
            var boxes:Class = lookup("com.tencent.morefun.naruto.plugin.ui.box.BoxManager");
            var names:Class = lookup("def.BoxDef");
            if (boxes["isShowingByName"]("MixGvgMainView") ||
                ("MIX_GVG_VIEW" in names && boxes["isShowingByName"](names["MIX_GVG_VIEW"]))) return "cross";
            if (boxes["isShowingByName"](names["GVG_VIEW"])) return "war";
            return "";
        }
        private static function loadPage(mode:String, now:Number):String {
            if (now >= loadAfter) {
                loadAfter = now + 300000;
                var link:Class = lookup("task.commands.HrefEventCommand");
                var open:Object = new link(mode == "cross" ? "gotoGuild,26900905" : "gotoGuild,26900605");
                open.call();
            }
            return "loading";
        }
        private static function request(id:String, mode:String, now:Number):String {
            var query:Class;
            try { query = lookup("gvg.command.RequestGvgInfoCommand"); }
            catch (missing:Error) { return loadPage(mode, now); }
            var events:Class = lookup("com.tencent.morefun.framework.base.CommandEvent");
            var cmd:Object = new query();
            var finish:Function = function(event:Object):void {
                cmd.removeEventListener(events["FINISH"], finish);
                cmd.removeEventListener(events["FAILD"], finish);
                if (ticket != id) return;
                pending = false;
                if (event.type == events["FINISH"]) info = cmd.gvgInfo;
            };
            cmd.addEventListener(events["FINISH"], finish);
            cmd.addEventListener(events["FAILD"], finish);
            pending = true;
            cmd.call();
            return "pending";
        }
        // Query callbacks only cache state. A separate, short-lived ticket authorizes one attempt.
        private static function run(action:String, id:String, mode:String):String {
            try {
                var now:Number = new Date().time;
                var hour:int = new Date(now + 28800000).hoursUTC;
                if (hour < 19 || hour >= 23 || !id || (mode != "war" && mode != "cross" && mode != "both")) return "closed";
                var app:Object = lookup("base.ApplicationData")["singleton"];
                var p:Object = app.selfInfo;
                var scene:Object = app.globelInfo;
                if (!p || !(scene.sceneId > 0) || (scene.sceneToId && scene.sceneToId != scene.sceneId)) return "busy";
                if (action == "query") {
                    ticket = id;
                    player = p;
                    expires = now + 10000;
                    info = null;
                    pending = false;
                }
                if (ticket != id || player !== p || now >= expires) return "expired";
                var inside:String = view();
                if (inside) return "inside:" + inside;
                if (app.isFightLock || p.isBattling || p.isInDungeon || p.isEscort || Number(p.teamId) > 0 ||
                    !p.state.getFlagByName("ACTION_CAN_CHANGE_SCENE") || !p.state.getFlagByName("ACTION_CAN_TRANSPORT")) return "busy";
                if (action == "query") return request(id, mode, now);
                if (pending) return "pending";
                if (!info || info.round == null || !(info.round >= 0) || int(info.round) != info.round) return "unknown";
                if (action == "poll") return "ready:" + int(info.round) + ":" +
                    (info.canEnter === true ? "1" : "0") + (info.canEnterMixGvg === true ? "1" : "0");
                if (action != "enter" || now < enterAfter || mode == "both" ||
                    (mode == "war" ? info.canEnter !== true : info.canEnterMixGvg !== true)) return "blocked";
                var entrance:Class;
                try {
                    entrance = lookup(mode == "war" ? "gvg.command.OpenGvgPanelCommand" :
                        "com.tencent.morefun.naruto.plugin.gvg.commands.RequestMixGvgEnterCommand");
                } catch (missing:Error) { return loadPage(mode, now); }
                var cmd:Object = new entrance();
                if (mode == "war") cmd.type = 0;
                ticket = null;
                enterAfter = now + 15000;
                cmd.call();
                return "sent";
            } catch (error:Error) { return "unknown"; }
        }
    }
}
EasyGvg.install();
