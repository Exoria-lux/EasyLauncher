// Compile-time names only. Flash Player provides the actual definitions at runtime.
package flash.display {
    public dynamic class DisplayObject {}
    public dynamic class Sprite extends DisplayObject {}
    public dynamic class Stage extends DisplayObject {}
}
package flash.events {
    public dynamic class Event {}
    public dynamic class MouseEvent extends Event {}
    public dynamic class FocusEvent extends Event {}
    public dynamic class KeyboardEvent extends Event {}
}
package flash.text {
    public dynamic class TextField extends flash.display.DisplayObject {}
    public dynamic class TextFormat {}
    public class TextFieldType {}
}
package flash.utils {
    public dynamic class Dictionary {}
    public function describeType(value:*):XML { return null; }
    public function getDefinitionByName(name:String):Object { return null; }
    public function getQualifiedClassName(value:*):String { return ""; }
    public function setTimeout(handler:Function, delay:Number):uint { return 0; }
    public function setInterval(handler:Function, delay:Number):uint { return 0; }
    public function clearTimeout(id:uint):void {}
}
package flash.external { public class ExternalInterface {} }
package flash.filters { public class GlowFilter {} }
package flash.geom { public dynamic class Point {} }
