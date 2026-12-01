// Run against a rendered game/result fixture after all images have decoded.
// Checks computed boxes, so intrinsic 160/640px image attributes cannot silently
// replace the responsive avatar footprint again.
async page => {
  await page.locator('.game-play-priority .flank-avatar-wrap .seat-card-avatar').first().waitFor();
  const images=await page.evaluate(()=>[...document.querySelectorAll('.game-play-priority .flank-avatar-wrap .seat-card-avatar img')].map(img=>{
    const avatar=img.closest('.seat-card-avatar'),box=img.getBoundingClientRect(),parent=avatar.getBoundingClientRect(),style=getComputedStyle(img);
    return {source:img.currentSrc||img.src,alt:img.alt,width:box.width,height:box.height,parentWidth:avatar.clientWidth,parentHeight:avatar.clientHeight,objectFit:style.objectFit,
      inside:box.left>=parent.left-.5&&box.top>=parent.top-.5&&box.right<=parent.right+.5&&box.bottom<=parent.bottom+.5,
      decoded:img.complete&&img.naturalWidth>0};
  }));
  if(images.length!==12)throw Error('Expected all 12 real player/role image elements, got '+images.length);
  const failures=images.filter(img=>!img.decoded||!img.inside||img.width>img.parentWidth+.5||img.height>img.parentHeight+.5||img.objectFit!=='cover');
  if(failures.length)throw Error('Role artwork exceeded its avatar footprint: '+JSON.stringify(failures));
  return {images:images.length,pass:true,boxes:images};
}
