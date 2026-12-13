import {expect,test} from "vitest";
import {applyAdjustments} from "../model/image-adjustments";

test("zero edits preserve RGBA and seeded grain is stable", () => {
  const data = new Uint8ClampedArray([56,76,120,111,120,153,89,255]);
  const render = (grain:number) => {
    const image = {data:data.slice(),width:2,height:1};
    applyAdjustments(image,{grain});
    return image.data;
  };
  expect(render(0)).toEqual(data);
  expect(render(60)).not.toEqual(data);
  expect(render(60)).toEqual(render(60));
  expect(render(60)[3]).toBe(111);
});

test("background removal preserves enclosed pixels matching the background", () => {
  const data = new Uint8ClampedArray(100).fill(255);
  for (let y=1;y<4;y++) for (let x=1;x<4;x++) {
    if (x!==2 || y!==2) data[(y*5+x)*4]=0;
  }
  applyAdjustments({width:5,height:5,data},{backgroundRemoval:10});
  expect(data[3]).toBe(0);
  expect(data[51]).toBe(255);
  expect(data[27]).toBe(255);
});
