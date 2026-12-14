package {
    import flash.display.DisplayObject;
    import flash.events.MouseEvent;
    import flash.utils.Dictionary;
    import flash.utils.getDefinitionByName;
    import flash.utils.setTimeout;

    // CompileBridge.java invokes install() from the ABC script initializer.
    // Collapse each new chat view once through its native button. Later manual
    // expansion is left untouched, including when the view changes layers.
    public class EasyChatCollapse {
        private static var manager:Object;
        private static var retry:uint;
        private static var seen:Dictionary = new Dictionary(true);

        public static function install():void {
            schedule();
        }

        private static function schedule():void {
            if (!retry) retry = setTimeout(bind, 500);
        }

        private static function bind():void {
            retry = 0;
            try {
                if (!manager) {
                    var type:Class = getDefinitionByName("com.tencent.morefun.naruto.plugin.ui.layer.LayoutManager") as Class;
                    manager = type["singleton"];
                }
                var view:DisplayObject = manager["getItemByItemName"]("chatView") as DisplayObject;
                if (view) queue(view);
            } catch (error:Error) {
                // LayoutManager has no item array until the playable stage initializes.
            }
            // A later role login can create another ChatView in the same movie.
            schedule();
        }

        private static function queue(view:DisplayObject):void {
            if (seen[view]) return;
            setTimeout(collapse, 0, view);
        }

        private static function collapse(view:DisplayObject):void {
            if (seen[view] || !view.stage) return;
            try {
                var ui:Object = Object(view)["chatUI"];
                var button:Object = ui ? ui["hideInputBarBtn"] : null;
                if (!button) return;
                if (button.visible) button.dispatchEvent(new MouseEvent(MouseEvent.CLICK));
                seen[view] = true;
            } catch (error:Error) {}
        }
    }
}
