export interface RoundTableSeatPosition { left: number; top: number; flank: 'left' | 'right' }

/** Leave room for horizontal nameplates instead of putting their centres on the edge.
 * Dense rooms use two seats on each pole and evenly spaced flanks. This keeps the
 * clockwise order while avoiding the near-identical y values at an ellipse's poles.
 */
export function roundTableSeatPositions(count: number): RoundTableSeatPosition[] {
  if (count < 1) return [];
  if (count <= 8) return Array.from({length: count}, (_, i) => {
    const angle = (-90 + i * 360 / count) * Math.PI / 180;
    const left = 50 + Math.cos(angle) * 36;
    return {left, top: 50 + Math.sin(angle) * 40, flank: left < 50 ? 'left' : 'right'};
  });
  const rightCount = Math.ceil((count - 4) / 2), leftCount = count - 4 - rightCount;
  const flank = (n: number, right: boolean): RoundTableSeatPosition[] => Array.from({length:n}, (_, i) => {
    const t = n === 1 ? .5 : i / (n - 1);
    const inset = i === 0 || i === n - 1 ? 14 : 11;
    return {left:right ? 100-inset : inset, top:22+t*56, flank:right?'right':'left'};
  });
  return [
    {left:36,top:10,flank:'left'}, {left:64,top:10,flank:'right'},
    ...flank(rightCount,true),
    {left:64,top:90,flank:'right'}, {left:36,top:90,flank:'left'},
    ...flank(leftCount,false).reverse(),
  ];
}
