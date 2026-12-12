/** Approved B coordinates relative to the existing avatar's outer box.
 * These badges straddle its upper edge; do not inset them over the face. */
export function seatCornerBadgeLayout(avatarSize:number){
  return {
    size:17,
    captain:{x:0,y:-2},
    vote:{x:avatarSize-16,y:-2},
  };
}

const selectionBans=new Set(['禁选','镇压','结茧','吞天','流沙','罚禁']);

/** Summarize effects only. Callers retain the full public sources in details. */
export function compactSeatRestrictions(labels:readonly string[]):string[]{
  const sources=[...new Set(labels)];
  const avoid=sources.includes('避嫌');
  const cannotSelect=sources.some(label=>selectionBans.has(label));
  const cannotVote=sources.includes('镇压')||sources.includes('禁投');
  return [
    ...(avoid?['避嫌']:cannotSelect?['禁选']:[]),
    ...(cannotVote?['禁投']:[]),
    ...sources.filter(label=>!selectionBans.has(label)&&label!=='避嫌'&&label!=='禁投'),
  ];
}
