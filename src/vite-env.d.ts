/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_ENV?: string;
  readonly VITE_DEFAULT_QUALITY_TIER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
