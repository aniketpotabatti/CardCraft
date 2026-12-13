import { Group, Rect } from "react-konva";
import { useEditorStore } from "../../model/store";
import type { Layer, ShapeLayer } from "../../model/types";

export function LayoutHandles({frame, layers, scale}:{frame:ShapeLayer; layers:Layer[];scale:number}) {
  const settings=frame.autoLayout!;
  const children=layers.filter(l=>l.parentId===frame.id && l.visible!==false && !l.autoSizing?.absolute);
  const vertical=settings.flow==="vertical";
  const second=children[1];
  function handle(key:"paddingLeft"|"paddingRight"|"paddingTop"|"paddingBottom"|"gap",
    x:number,y:number,alongX:boolean,sign=1) {
    const w=(alongX ? 5 : 20)/scale, h=(alongX ? 20 : 5)/scale;
    return <Rect key={key} name={"layout-"+key} x={x} y={y} width={w} height={h}
      offsetX={w/2} offsetY={h/2} hitStrokeWidth={10/scale} cornerRadius={3/scale}
      fill="#ed4a9a" stroke="#fff" strokeWidth={1/scale} draggable
      onMouseDown={e=>{e.cancelBubble=true;}} onClick={e=>{e.cancelBubble=true;}}
      onDragMove={e=>{if(alongX) e.target.y(y); else e.target.x(x);}}
      onDragEnd={e=>{
        const delta=alongX ? e.target.x()-x : e.target.y()-y;
        e.target.position({x,y});
        const value=Math.min(100000,Math.max(0,Math.round(settings[key]+sign*delta)));
        useEditorStore.getState().updateLayer(frame.id,{autoLayout:{...settings,[key]:value}});
      }}/>;
  }
  return <Group name="editor-overlay" x={frame.x} y={frame.y} rotation={frame.rotation}>
    {handle("paddingLeft",settings.paddingLeft,frame.height*.38,true)}
    {handle("paddingRight",frame.width-settings.paddingRight,frame.height*.62,true,-1)}
    {handle("paddingTop",frame.width*.38,settings.paddingTop,false)}
    {handle("paddingBottom",frame.width*.62,frame.height-settings.paddingBottom,false,-1)}
    {second && !settings.autoGap && handle("gap",
      second.x-frame.x+(vertical ? second.width/2 : -settings.gap/2),
      second.y-frame.y+(vertical ? -settings.gap/2 : ("height" in second ? second.height : second.fontSize)/2),!vertical)}
  </Group>;
}
