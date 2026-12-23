/** Transient notices and in-room alerts auto-dismiss after a short interval. */
export class TimedNotice {
  private timer:unknown;
  private generation=0;
  constructor(
    private readonly read:()=>string,
    private readonly write:(value:string)=>void,
    private readonly redraw:()=>void,
    private readonly schedule:(callback:()=>void,delay:number)=>unknown=(callback,delay)=>setTimeout(callback,delay),
    private readonly cancel:(timer:unknown)=>void=timer=>clearTimeout(timer as ReturnType<typeof setTimeout>),
    private readonly defaultDelay=2000,
  ){}
  show(message:string,delay=this.defaultDelay):void{
    this.clear();
    const generation=++this.generation;
    this.write(message);this.redraw();
    if(delay<=0)return;
    this.timer=this.schedule(()=>{
      if(generation!==this.generation)return;
      this.timer=undefined;
      if(this.read()===message){this.write('');this.redraw();}
    },delay);
  }
  clear():void{
    if(this.timer!==undefined){this.cancel(this.timer);this.timer=undefined;}
    this.generation++;
  }
}
