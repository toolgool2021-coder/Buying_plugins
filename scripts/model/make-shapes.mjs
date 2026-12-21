// npm install three@0.180.0 in this directory before regenerating the outlines.
import {Shape, ShapeUtils, Vector2} from 'three';
import {writeFileSync} from 'node:fs';
const body=new Shape();
const line=(x,y)=>body.lineTo(x,y);
const arc=(...a)=>body.bezierCurveTo(...a);
body.moveTo(-.87,1);
line(-.33,1);
arc(-.229,1,-.217,1.04,-.266,1.14);
arc(-.38,1.36,-.2,1.56,0,1.56);
arc(.202,1.56,.38,1.36,.266,1.14);
arc(.217,1.04,.23,1,.33,1);
line(.875,1);arc(.961,1,1,.947,1,.875);
line(1,.33);arc(1,.229,1.04,.217,1.14,.266);
arc(1.36,.38,1.56,.2,1.56,0);arc(1.56,-.2,1.36,-.38,1.14,-.266);
arc(1.04,-.217,1,-.23,1,-.33);
line(1,-.875);arc(1,-.955,.949,-1,.875,-1);
line(.347,-1);
arc(.236,-1,.221,-.937,.272,-.847);
arc(.413,-.597,.222,-.414,0,-.414);
arc(-.222,-.414,-.413,-.597,-.272,-.847);
arc(-.221,-.937,-.236,-1,-.347,-1);
line(-.875,-1);arc(-.955,-1,-1,-.947,-1,-.875);
line(-1,-.347);
arc(-1,-.236,-.937,-.221,-.847,-.272);
arc(-.597,-.413,-.414,-.222,-.414,0);
arc(-.414,.222,-.597,.413,-.847,.272);
arc(-.937,.221,-1,.236,-1,.347);
line(-1,.875);arc(-1,.955,-.949,1,-.87,1);
const left=[[-.46,.085],[-.104,.287],[-.104,.165],[-.333,.033],[-.104,-.104],[-.104,-.229],[-.46,-.023]];
const right=left.map(([x,y])=>[.334-x,y]);
const slash=[[.018,-.349],[.151,-.349],[.355,.441],[.218,.441]];
// Return counterclockwise outlines and face triangulation. The runtime builds
// the bevel rings and all the longitudinal faces from this indexed contour.
const make=arr=>{
 const points=arr.map(([x,y])=>new Vector2(x,y));
 if(ShapeUtils.isClockWise(points))points.reverse();
 const faces=ShapeUtils.triangulateShape(points,[]);
 return {points:points.map(v=>v.toArray().map(x=>Math.round(x*1e5)/1e5)),faces};
};
const model=[make(body.getPoints(9).slice(0,-1).map(v=>v.toArray())),...[left,slash,right].map(shape=>make(shape.map(([x,y])=>[x*.895+.125,y*.965+.045])))];
writeFileSync(new URL('../../public/outlines.js',import.meta.url),'window.TLGeometry='+JSON.stringify(model)+';\n');
