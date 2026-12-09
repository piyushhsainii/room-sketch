import {useSyncExternalStore} from 'react';
import {useProgress} from '@react-three/drei';
// LoadingManager can announce a new request while a Suspense child is rendering.
// Notify React after that render has yielded, and coalesce the same-turn events.
function subscribe(listener:()=>void){
 let queued=false,active=true;
 const stop=useProgress.subscribe(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;if(active)listener();});});
 return ()=>{active=false;stop();};
}
const initial=useProgress.getState();
export function useSceneAssetProgress(){return useSyncExternalStore(subscribe,useProgress.getState,()=>initial);}
