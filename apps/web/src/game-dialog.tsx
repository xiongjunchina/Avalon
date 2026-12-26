import { createRoot } from 'react-dom/client';
import { Modal } from './Modal';

type Request = { message:string; kind:'notice'|'confirm'|'input'; initial?:string };

export function GameDialog({request,finish}:{request:Request;finish:(result:string|null)=>void}){
  const {kind,message,initial}=request;
  const title=kind==='notice'?'提示':kind==='confirm'?'请确认':'填写信息';
  return <Modal label={title} scene="gate" onClose={()=>finish(null)}>
    <form className="game-prompt" onSubmit={event=>{
      event.preventDefault();
      finish(String(new FormData(event.currentTarget).get('answer')??''));
    }}>
      <h3>{title}</h3>
      <p id="game-question">{message}</p>
      {kind==='input'&&<input name="answer" aria-labelledby="game-question" defaultValue={initial} autoComplete="off" />}
      <div>
        {kind!=='notice'&&<button type="button" className="secondary" onClick={()=>finish(null)}>取消</button>}
        <button type="submit">{kind==='notice'?'知道了':'确定'}</button>
      </div>
    </form>
  </Modal>;
}

// A nested dialog must enter the browser's top layer above the current game sheet.
function ask(request:Request){
  return new Promise<string|null>(resolve=>{
    const host=document.createElement('div');
    document.body.appendChild(host);
    const root=createRoot(host);
    let done=false;
    const finish=(value:string|null)=>{
      if(done)return;
      done=true;
      root.unmount();
      host.remove();
      resolve(value);
    };
    root.render(<GameDialog request={request} finish={finish}/>);
  });
}
export function gameNotice(message:string){void ask({kind:'notice',message});}
export async function gameConfirm(message:string){return (await ask({kind:'confirm',message}))!==null;}
export function gameInput(message:string,initial:string){return ask({kind:'input',message,initial});}
