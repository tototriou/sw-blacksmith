// L'application Android (docs/02-app/mobile/) : Capacitor affiche le build du
// site (`dist/`) dans une WebView. À la racine parce que la CLI de Capacitor
// lit le package.json du dossier de sa configuration ; le projet Android, lui,
// vit dans `mobile/android`.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // ⚠️ DÉFINITIF : Android reconnaît l'app installée, ses mises à jour et
  // (dès 2027) son enregistrement par ce nom de paquet. Le même que celui de
  // l'application de bureau (electron-builder.yml).
  appId: 'com.swblacksmith.app',
  appName: 'SW Blacksmith',
  webDir: 'dist',
  android: {
    path: 'mobile/android',
  },
};

export default config;
