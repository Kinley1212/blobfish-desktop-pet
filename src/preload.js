const { contextBridge, ipcRenderer } = require('electron');

// Sandboxed preload scripts only receive Electron's limited require shim, so
// keep this platform gate self-contained instead of importing app modules.
const petDialogueEnabled = process.platform !== 'win32';
const petAPI = {
  getCharacterPack: () => ipcRenderer.invoke('character-pack:get'),
  getPetConfig: () => ipcRenderer.invoke('pet-config:get'),
  getAgentState: () => ipcRenderer.invoke('agent-state:get'),
  getTaskStatus: () => ipcRenderer.invoke('task-status:get'),
  getClockSummary: () => ipcRenderer.invoke('clock-summary:get'),
  getPerformanceSample: () => ipcRenderer.invoke('performance-sample:get'),
  onDirection: (callback) => ipcRenderer.on('direction', (_event, dir) => callback(dir)),
  onSpeech: (callback) => ipcRenderer.on('speech', (_event, message) => callback(message)),
  onAgentState: (callback) => ipcRenderer.on('agent-state', (_event, state) => callback(state)),
  onTaskStatus: (callback) => ipcRenderer.on('task-status', (_event, state) => callback(state)),
  onClockState: (callback) => ipcRenderer.on('clock-state', (_event, state) => callback(state)),
  onCharacterPack: (callback) => ipcRenderer.on('character-pack', (_event, pack) => callback(pack)),
  onPetLayout: (callback) => ipcRenderer.on('pet-layout', (_event, layout) => callback(layout)),
  onSceneLayout: (callback) => ipcRenderer.on('scene-layout', (_event, layout) => callback(layout)),
  reportSceneAlertBounds: (bounds) => ipcRenderer.send('scene-alert-bounds', bounds),
  onPetConfig: (callback) => ipcRenderer.on('pet-config', (_event, config) => callback(config)),
  onPerformanceSample: (callback) => ipcRenderer.on('performance-sample', (_event, sample) => callback(sample)),
  onBump: (callback) => ipcRenderer.on('bump', () => callback()),
  onPetAction: (callback) => ipcRenderer.on('pet-action', (_event, action) => callback(action)),
  onPetEffect: (callback) => ipcRenderer.on('pet-effect', (_event, effect) => callback(effect)),
  onCheckHover: (callback) => ipcRenderer.on('check-hover', (_event, x, y) => callback(x, y)),
  setPaused: (value) => ipcRenderer.send('pause', value),
  setHoverPaused: (value) => ipcRenderer.send('hover-pause', value),
  petClicked: () => ipcRenderer.send('pet-clicked'),
  petStroked: (streak) => ipcRenderer.send('pet-stroked', streak),
  showContextMenu: () => ipcRenderer.send('pet-context-menu'),
  snoozeClockAlert: (id, minutes) => ipcRenderer.invoke('clock-alert:snooze', id, minutes),
  dismissClockAlert: (id) => ipcRenderer.invoke('clock-alert:dismiss', id),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: (dx, dy) => ipcRenderer.send('drag-move', dx, dy),
  dragEnd: (vx, vy) => ipcRenderer.send('drag-end', vx, vy),
  reportVisualBounds: (bounds) => ipcRenderer.send('pet-visual-bounds', bounds),
};

if (petDialogueEnabled) {
  Object.assign(petAPI, {
    onDialogueReaction: (callback) => ipcRenderer.on('dialogue-reaction', (_event, reaction) => callback(reaction)),
    onChatInvite: (callback) => ipcRenderer.on('chat-invite', (_event, invite) => callback(invite)),
    openChat: () => ipcRenderer.send('pet-open-chat'),
  });
}

contextBridge.exposeInMainWorld('petAPI', Object.freeze(petAPI));
