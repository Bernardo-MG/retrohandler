import { contextBridge, ipcRenderer } from 'electron';
import { createCollectionDesktopApi } from './desktop-api';

contextBridge.exposeInMainWorld('retrohandler', createCollectionDesktopApi(ipcRenderer));
