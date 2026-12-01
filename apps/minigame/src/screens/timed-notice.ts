/** A copied-link acknowledgement is transient; errors use their own persistent state. */
export class TimedNotice {
  private timer:unknown;
  private generation=0;
  constructor(
    private readonly read:()=>string,
    private readonly write:(value:string)=>void,
    private readonly redraw:()=>void,
    private readonly schedule:(callback:()=>void,delay:number)=>unknown=(callback,delay)=>setTimeout(callback,delay),
    private readonly cancel:(timer:unknown)=>void=timer=>clearTimeout(timer as ReturnType<typeof setTimeout>),
  ){}
  show(message:string):void{
    if(this.timer!==undefined)this.cancel(this.timer);
    const generation=++this.generation;
    this.write(message);this.redraw();
    this.timer=this.schedule(()=>{
      if(generation!==this.generation)return;
      this.timer=undefined;
      if(this.read()===message){this.write('');this.redraw();}
    },2000);
  }
}
