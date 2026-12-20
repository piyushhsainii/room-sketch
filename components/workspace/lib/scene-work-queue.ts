export type SceneWorkProgress = {busy:boolean;completed:number;pending:number};
type Job = {key:object;run:()=>Promise<void>;cancelled:boolean};
/** Yield to a frame when available, including tabs whose frame callbacks are throttled. */
export function scheduleSceneFrame(callback:()=>void):()=>void {
 let frame:number|undefined;let timer:ReturnType<typeof setTimeout>|undefined;let finished=false;
 const cancel=()=>{if(frame!==undefined)cancelAnimationFrame(frame);if(timer!==undefined)clearTimeout(timer);};
 const run=()=>{if(finished)return;finished=true;cancel();callback();};
 frame=requestAnimationFrame(run);timer=setTimeout(run,50);
 return ()=>{finished=true;cancel();};
}
/** One bounded scene commit at a time, yielding to input and paint between commits. */
export class SceneWorkQueue {
 private pending:Job[]=[];private active=false;private disposed=false;private cancelFrame:(()=>void)|undefined;private completed=0;private generation=0;
 constructor(private report:(progress:SceneWorkProgress)=>void,private failure:(error:unknown)=>void=()=>{}){}
 enqueue(key:object,run:()=>Promise<void>){
  this.pending=this.pending.filter(job=>job.key!==key);
  const job={key,run,cancelled:false};this.pending.push(job);this.publish();this.schedule();
  return ()=>{job.cancelled=true;this.pending=this.pending.filter(item=>item!==job);this.publish();};
 }
 private publish(){if(!this.disposed)this.report({busy:this.active||this.pending.some(job=>!job.cancelled),completed:this.completed,pending:this.pending.filter(job=>!job.cancelled).length+Number(this.active)});}
 private schedule(){if(this.disposed||this.active||this.cancelFrame!==undefined)return;
  this.cancelFrame=scheduleSceneFrame(()=>{this.cancelFrame=undefined;void this.next();});
 }
 private async next(){
  if(this.disposed)return;let job=this.pending.shift();while(job?.cancelled)job=this.pending.shift();
  if(!job){this.publish();return;}
  const generation=this.generation;
  this.active=true;this.publish();
  try{await job.run();}catch(error){if(!this.disposed&&generation===this.generation)this.failure(error);}finally{if(generation!==this.generation)return;this.active=false;this.completed++;this.publish();if(this.pending.length)this.schedule();}
 }
 resume(){this.disposed=false;this.publish();if(this.pending.length)this.schedule();}
 dispose(){this.generation++;this.active=false;this.disposed=true;this.pending=[];this.cancelFrame?.();this.cancelFrame=undefined;}
}
