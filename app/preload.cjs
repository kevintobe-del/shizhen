const {contextBridge,ipcRenderer}=require('electron')
const api={}
for(const name of ['ytSession','openCompass','clearCompass','compassState','traceNotes','traceSaveNote','traceAccess','traceSnapshot','traceHistory','tracePaste','traceStart','traceStop','traceClear','traceReveal','traceCollect','choose','output','start','stop','reveal','history','catalog','scenes','collection','save','read','purge','exit','min','max','inspect','copy']){
  api[name]=(...args)=>ipcRenderer.invoke('sz:'+name,...args)
}
api.onJob=handler=>ipcRenderer.on('sz:event',(_,data)=>handler(data))
contextBridge.exposeInMainWorld('studio',api)
