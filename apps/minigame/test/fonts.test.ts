import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installWebFonts } from '../src/platform/fonts.js';

test('native font loader uses packaged web fonts and tolerates unavailable fonts', () => {
  const paths: string[] = [];
  installWebFonts({ loadFont(path) { paths.push(path); if(path.includes('display')) throw new Error('old runtime'); return path.includes('sans') ? null : 'LocalCalligraphy'; } });
  assert.deepEqual(paths, ['art/fonts/calligraphy.ttf','art/fonts/sans.ttf']);
  assert.doesNotThrow(() => installWebFonts({}));
});

test('all bundled web fonts are TrueType files with their redistribution licenses', async () => {
  for(const name of ['calligraphy','display','sans']) {
    const font=await readFile(new URL('../assets/fonts/'+name+'.ttf',import.meta.url));
    assert.equal(font.subarray(0,4).toString('hex'),'00010000');
    const license=await readFile(new URL('../assets/fonts/'+name+'-OFL.txt',import.meta.url),'utf8');
    assert.match(license,/SIL OPEN FONT LICENSE/);
  }
});


test('ordinary UI restores the actual web display font and one bold weight from the existing subpackage',()=>{
 const paths:string[]=[],families:string[]=[];let redraws=0;
 installWebFonts({loadFont:(path)=>{paths.push(path);return path;},loadSubpackage:options=>{families.push(options.name);options.success();}},()=>redraws++);
 assert.deepEqual(families,['web-fonts']);assert.deepEqual(paths,['art/fonts/calligraphy.ttf','art/fonts/sans.ttf','web-fonts/display.ttf','web-fonts/sans700.ttf','web-fonts/homeInterface.ttf']);assert.equal(redraws,2);
});


test('document wrapping measures the requested font family instead of always using sans',async()=>{
 const {setDocumentTextMeasurer,layoutDocument}=await import('../src/ui/web-document-layout.js');
 const calls:Array<string|undefined>=[];
 setDocumentTextMeasurer((value,size,face?:string)=>{calls.push(face);return value.length*size;});
 try{
  layoutDocument({title:'仙友',rows:[],web:{page:'sheet',document:{kind:'admin-friends',modal:true,adminFriendOwner:'很长的仙友昵称',adminFriends:[]}}},{width:320,height:568,top:0,bottom:0});
  assert.ok(calls.includes('display'));
 }finally{setDocumentTextMeasurer(undefined);}
});

test('failed local fonts retry with a cooldown and stop after successful installation',()=>{
 let now=0,attempts=0,redraws=0;
 const retry=installWebFonts({loadFont:path=>{attempts++;if(attempts<=2)throw Error('temporarily unavailable');return path;}},()=>redraws++,()=>now);
 assert.equal(attempts,2);retry();assert.equal(attempts,2);
 now=30000;retry();assert.equal(attempts,4);assert.equal(redraws,1);
 now=60000;retry();assert.equal(attempts,4);
});
