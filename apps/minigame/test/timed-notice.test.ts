import assert from 'node:assert/strict';
import test from 'node:test';
import {TimedNotice} from '../src/screens/timed-notice.js';

test('copy acknowledgements disappear after two seconds and redraw the current view',()=>{
  let text='',redraws=0;const tasks:{callback:()=>void;delay:number}[]=[];
  const notice=new TimedNotice(()=>text,value=>{text=value;},()=>{redraws++;},(callback,delay)=>{tasks.push({callback,delay});return tasks.length;},()=>{});
  notice.show('房间邀请链接已复制');
  assert.equal(text,'房间邀请链接已复制');assert.equal(tasks[0]?.delay,2000);
  tasks[0]!.callback();assert.equal(text,'');assert.equal(redraws,2);
});

test('an expired copy acknowledgement cannot clear a newer notice',()=>{
  let text='';const tasks:(()=>void)[]=[],cancelled:unknown[]=[];
  const notice=new TimedNotice(()=>text,value=>{text=value;},()=>{},callback=>{tasks.push(callback);return tasks.length;},timer=>{cancelled.push(timer);});
  notice.show('仙友码已复制');notice.show('房间号已复制');
  assert.deepEqual(cancelled,[1]);tasks[0]!();assert.equal(text,'房间号已复制');
  text='房间密码需要更新';tasks[1]!();assert.equal(text,'房间密码需要更新');
});
