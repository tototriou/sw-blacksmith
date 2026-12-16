package com.swblacksmith.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// La mise à jour de l'app (docs/02-app/mobile/, « La mise à jour ») : la page
// a vu une version plus récente (src/lib/miseAJourMobile.ts) et l'utilisateur
// a touché « Mettre à jour ». L'APK de la dernière release est téléchargé
// dans le cache de l'app, puis confié à l'installateur d'Android, qui demande
// confirmation. Android refuse un APK d'une autre clé ou d'un autre paquet :
// seule la vraie suite de l'app s'installe par-dessus.
//
// ⚠️ **Une seule adresse**, écrite ici et non reçue de la page : le fichier de
// la dernière release (`TELECHARGEMENTS.android` de src/lib/bureau.ts, comparé
// par tests/mobile.test.ts).
// ⚠️ Les noms `MiseAJour`, `telecharger`, `installer` et `issue` sont ceux que
// la page appelle (src/lib/pontMobile.ts) : tests/mobile.test.ts les compare.
@CapacitorPlugin(name = "MiseAJour")
public class MiseAJourPlugin extends Plugin {

    static final String ADRESSE_APK = "https://github.com/tototriou/sw-forge/releases/latest/download/SW-Blacksmith.apk";
    private static final String TYPE_APK = "application/vnd.android.package-archive";

    // Dans le cache : Android peut le vider, l'app le retélécharge au besoin.
    private File fichier() {
        return new File(new File(getContext().getCacheDir(), "mise-a-jour"), "SW-Blacksmith.apk");
    }

    @PluginMethod
    public void telecharger(PluginCall call) {
        new Thread(() -> {
            File cible = fichier();
            File partiel = new File(cible.getParentFile(), "SW-Blacksmith.apk.partiel");
            HttpURLConnection connexion = null;
            try {
                cible.getParentFile().mkdirs();
                // GitHub renvoie vers son stockage, sur un autre hôte en https :
                // HttpURLConnection suit cette redirection.
                connexion = (HttpURLConnection) new URL(ADRESSE_APK).openConnection();
                connexion.setInstanceFollowRedirects(true);
                connexion.setConnectTimeout(15000);
                connexion.setReadTimeout(30000);
                if (connexion.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IOException("HTTP " + connexion.getResponseCode());
                }
                try (InputStream entree = connexion.getInputStream(); OutputStream sortie = new FileOutputStream(partiel)) {
                    byte[] tampon = new byte[64 * 1024];
                    int lus;
                    while ((lus = entree.read(tampon)) != -1) {
                        sortie.write(tampon, 0, lus);
                    }
                }
                // Un téléchargement interrompu ne laisse jamais un APK tronqué à installer.
                if (!partiel.renameTo(cible)) {
                    throw new IOException("fichier inaccessible");
                }
                call.resolve(new JSObject());
            } catch (IOException | RuntimeException e) {
                partiel.delete();
                call.reject("téléchargement impossible", e);
            } finally {
                if (connexion != null) {
                    connexion.disconnect();
                }
            }
        }).start();
    }

    // `issue` : `installation` (l'installateur d'Android est ouvert),
    // `autorisation` (Android demande d'abord d'autoriser SW Blacksmith à
    // installer des applications : l'utilisateur revient, puis retouche
    // « Installer »), `absent` (rien de téléchargé, ou vidé par Android).
    @PluginMethod
    public void installer(PluginCall call) {
        JSObject reponse = new JSObject();
        File apk = fichier();
        if (!apk.isFile()) {
            reponse.put("issue", "absent");
            call.resolve(reponse);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent reglage = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            reglage.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(reglage);
            reponse.put("issue", "autorisation");
            call.resolve(reponse);
            return;
        }
        Uri contenu = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent installation = new Intent(Intent.ACTION_VIEW);
        installation.setDataAndType(contenu, TYPE_APK);
        installation.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(installation);
        } catch (RuntimeException e) {
            call.reject("installateur introuvable", e);
            return;
        }
        reponse.put("issue", "installation");
        call.resolve(reponse);
    }
}
