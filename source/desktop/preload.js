// A small, safe bridge between the page and the desktop app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('groDesktop', {
  googleCode: (clientId, proof, hint) => ipcRenderer.invoke('gro:google', String(clientId), { proof: String(proof), hint: String(hint) }),
  google: clientId => ipcRenderer.invoke('gro:google', String(clientId)),
  popOut: id => ipcRenderer.invoke('gro:pop', String(id)),
  focus: id => ipcRenderer.send('gro:focus', String(id)),
  studio: (what, args) => ipcRenderer.invoke('gro:studio', String(what), args || {}),
  shot: box => ipcRenderer.invoke('gro:shot', box || {}),
  front: () => ipcRenderer.send('gro:front'),
  list: () => ipcRenderer.invoke('gro:list'),
  onClosed: cb => ipcRenderer.on('gro:closed', (_e, id) => cb(id)),
  update: {
    info: () => ipcRenderer.invoke('gro:update:info'),
    setUrl: url => ipcRenderer.invoke('gro:update:setUrl', String(url || '')),
    check: () => ipcRenderer.invoke('gro:update:check'),
    installFile: () => ipcRenderer.invoke('gro:update:file'),
    relaunch: () => ipcRenderer.send('gro:relaunch'),
    onUpdated: cb => ipcRenderer.on('gro:updated', (_e, v) => cb(v))
  }
});
