'use strict';
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('desktopWizard', {
  getConfig: () => ipcRenderer.invoke('wizard:get-config'),
  pickFolder: () => ipcRenderer.invoke('wizard:pick-folder'),
  pickServiceAccountJson: () => ipcRenderer.invoke('wizard:pick-sa-json'),
  saveAndLaunch: config => ipcRenderer.invoke('wizard:save-and-launch', config),
  openDataFolder: dir => ipcRenderer.invoke('wizard:open-folder', dir),
});
