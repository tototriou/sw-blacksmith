/// <reference types="vite/client" />

// Version de l'app, injectée au build depuis package.json (voir vite.config.ts).
declare const __APP_VERSION__: string;

// Un fichier binaire importé dans le service (`api/`) : ses octets, par le
// chargeur `binary` d'esbuild (scripts/construire-api.mjs). L'app, elle,
// le demande par son adresse (src/workers/lectureCapture.worker.ts).
declare module '*.bin' {
  const octets: Uint8Array;
  export default octets;
}
