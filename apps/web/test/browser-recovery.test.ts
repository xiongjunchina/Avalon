import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';

test('missing ResizeObserver leaves the initial measurement and window-resize fallback usable',async()=>{
  const support=await import('../src/browser-support.js').catch(()=>({})) as any;
  assert.equal(typeof support.observeElementSizes,'function');
  const original=globalThis.ResizeObserver;
  try{
    Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:undefined});
    const cleanup=support.observeElementSizes([{}],()=>{throw new Error('native observer absent');});
    assert.equal(typeof cleanup,'function');
    assert.doesNotThrow(cleanup);
  }finally{Object.defineProperty(globalThis,'ResizeObserver',{configurable:true,value:original});}
});

test('a dialog without native showModal opens, closes and restores focus safely',async()=>{
  const support=await import('../src/browser-support.js').catch(()=>({})) as any;
  assert.equal(typeof support.openModalDialog,'function');
  const attrs=new Map<string,string>(),listeners=new Map<string,Function>();let focused=0,restored=0,cancelled=0;
  const previous={isConnected:true,focus:()=>restored++};
  const dialog={ownerDocument:{activeElement:previous},setAttribute:(k:string,v:string)=>attrs.set(k,v),removeAttribute:(k:string)=>attrs.delete(k),
    addEventListener:(k:string,v:Function)=>listeners.set(k,v),removeEventListener:(k:string)=>listeners.delete(k),querySelectorAll:()=>[],focus:()=>focused++};
  const close=support.openModalDialog(dialog,()=>cancelled++);
  assert.equal(attrs.has('open'),true);assert.equal(focused,1);
  listeners.get('keydown')?.({key:'Escape',preventDefault(){}});
  assert.equal(cancelled,1);
  close();assert.equal(attrs.has('open'),false);assert.equal(restored,1);assert.equal(listeners.size,0);
});

test('render failures retain an accessible retry surface instead of an empty root',async()=>{
  const module=await import('../src/GameErrorBoundary.js').catch(()=>({})) as any;
  assert.equal(typeof module.GameErrorBoundary,'function');
  const Boundary=module.GameErrorBoundary;
  const boundary=new Boundary({children:'original game'});
  boundary.state=Boundary.getDerivedStateFromError(new Error('render regression'));
  const html=renderToStaticMarkup(boundary.render());
  assert.match(html,/role="alert"/);assert.match(html,/重试显示/);assert.match(html,/重新加载/);
  assert.doesNotMatch(html,/render regression/,'internal errors stay in diagnostics');
  const original=console.error,logged:unknown[][]=[];console.error=(...args)=>{logged.push(args);};
  try{boundary.componentDidCatch(new Error('render regression'),{componentStack:'\n at GamePanel'});}finally{console.error=original;}
  assert.ok(logged.some(args=>args.some(value=>value instanceof Error)),'preserve the original exception');
});
