import type { DesktopApi } from '../desktop-api';
declare global {
  interface Window {
    retrohandler: DesktopApi;
  }
}
export {};
