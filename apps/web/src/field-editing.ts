import {useEffect, type KeyboardEvent} from 'react';

/** Ignore the Enter that commits an in-progress IME candidate. */
export function finishField(event:KeyboardEvent<HTMLInputElement>,next?:string){
  if(event.key!=='Enter'||event.nativeEvent.isComposing||event.keyCode===229)return;
  event.preventDefault();
  if(next)document.getElementById(next)?.focus();
  else event.currentTarget.blur();
}

export function usePrivateDraft(clear:(value:string)=>void,confirm?:(value:string)=>void){
  useEffect(()=>{
    const reset=()=>{clear('');confirm?.('');};
    const hide=()=>{if(document.hidden)reset();};
    window.addEventListener('pagehide',reset);
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      window.removeEventListener('pagehide',reset);
      document.removeEventListener('visibilitychange',hide);
    };
  },[clear,confirm]);
}
