/// <reference types="vite/client" />

declare module "*?inline" {
  const content: string;
  export default content;
}
declare module "*?url" {
  const url: string;
  export default url;
}

/** True only in `vite build --mode development` (the `dev` script). Gates the `?state=` switch. */
declare const __TLDA_DEV__: boolean;
