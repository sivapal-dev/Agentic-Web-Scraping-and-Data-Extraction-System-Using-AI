// Ambient declarations so TS hints don't break when using window.api in JSX files
export {}

declare global {
  interface Window {
    electron: any
    api: any
  }
}
