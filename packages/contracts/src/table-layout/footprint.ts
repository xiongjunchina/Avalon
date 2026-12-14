import tableFootprint from './perspective-table-footprint.json' with {type:'json'};

export interface TablePoint {x:number;y:number}
export interface TableRect {x:number;y:number;width:number;height:number}

// The original horizontal composition remains the seating reference. The new
// perspective painting has its own natural aspect; it is contained inside the
// ring, rather than stretched to imitate the players' ellipse.
export const ROUND_TABLE_ASPECT_RATIO=960/570;
export const TABLE_ART_ASPECT_RATIO=tableFootprint.aspectRatio;
export const PERSPECTIVE_TABLE_ASPECT_RATIO=TABLE_ART_ASPECT_RATIO;
export const TABLE_ENTITY_FOOTPRINT={...tableFootprint,polygon:tableFootprint.polygon.map(([x,y])=>({x,y}))};

/** SAT on the actual opaque artwork. Transparent PNG corners and the soft
 * surrounding mist may overlap a card; opaque table pixels may not. */
export function convexPolygonIntersectsRect(polygon:readonly TablePoint[],rect:TableRect,gap=0):boolean {
  if(polygon.length<3)return false;
  const corners=[{x:rect.x-gap,y:rect.y-gap},{x:rect.x+rect.width+gap,y:rect.y-gap},{x:rect.x+rect.width+gap,y:rect.y+rect.height+gap},{x:rect.x-gap,y:rect.y+rect.height+gap}];
  const axes=[{x:1,y:0},{x:0,y:1},...polygon.map((p,i)=>({x:polygon[(i+1)%polygon.length]!.y-p.y,y:p.x-polygon[(i+1)%polygon.length]!.x}))];
  return axes.every(axis=>{
    const a=polygon.map(p=>p.x*axis.x+p.y*axis.y),b=corners.map(p=>p.x*axis.x+p.y*axis.y);
    return Math.max(...a)>Math.min(...b)+1e-7&&Math.max(...b)>Math.min(...a)+1e-7;
  });
}
