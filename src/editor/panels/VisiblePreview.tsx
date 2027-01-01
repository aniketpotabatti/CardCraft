import { memo, useEffect, useRef, useState } from "react";
import type { Slide } from "../../model/types";
import { SlidePreview } from "./SlidePreview";

// Keep the grid's geometry stable for zoom-to-fit and minimap navigation.
export const VisiblePreview = memo(function VisiblePreview({slide,className="",fixed=false}:{
  slide:Slide; className?:string; fixed?:boolean;
}) {
  const node=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(()=>typeof IntersectionObserver==="undefined");
  useEffect(()=>{
    if(!node.current || typeof IntersectionObserver==="undefined") return;
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),
      {rootMargin:"200px"});
    observer.observe(node.current);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={node} className={"overflow-hidden bg-black/5 "+className}
    style={fixed?undefined:{aspectRatio:slide.width/slide.height}}>
    {visible && <SlidePreview slide={slide} className="size-full"/>}
  </div>;
});
