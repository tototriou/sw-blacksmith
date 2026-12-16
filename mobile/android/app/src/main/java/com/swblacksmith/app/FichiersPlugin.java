package com.swblacksmith.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

// L'enregistrement d'un fichier exporté (prépa, équipes, recommandations…) :
// la WebView d'Android ignore un lien de téléchargement, donc la page passe
// par ici (src/lib/pontMobile.ts). La boîte « Enregistrer sous » du système
// laisse choisir l'endroit ; l'app n'a besoin d'aucune permission, et n'écrit
// que le fichier désigné.
//
// ⚠️ Les noms `Fichiers`, `enregistrer`, `nom`, `texte` et `enregistre` sont
// ceux que la page appelle : tests/mobile.test.ts vérifie qu'ils concordent.
@CapacitorPlugin(name = "Fichiers")
public class FichiersPlugin extends Plugin {

    @PluginMethod
    public void enregistrer(PluginCall call) {
        String nom = call.getString("nom");
        if (nom == null || nom.isEmpty() || call.getString("texte") == null) {
            call.reject("nom et texte attendus");
            return;
        }
        Intent demande = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        demande.addCategory(Intent.CATEGORY_OPENABLE);
        demande.setType("application/json");
        demande.putExtra(Intent.EXTRA_TITLE, nom);
        startActivityForResult(call, demande, "fichierChoisi");
    }

    @ActivityCallback
    private void fichierChoisi(PluginCall call, ActivityResult resultat) {
        if (call == null) {
            return;
        }
        Intent retour = resultat.getData();
        Uri fichier = retour == null ? null : retour.getData();
        JSObject reponse = new JSObject();
        if (resultat.getResultCode() != Activity.RESULT_OK || fichier == null) {
            reponse.put("enregistre", false);
            call.resolve(reponse);
            return;
        }
        // `wt` : un fichier existant que l'utilisateur a choisi de remplacer est
        // tronqué, pas complété.
        try (OutputStream sortie = getContext().getContentResolver().openOutputStream(fichier, "wt")) {
            if (sortie == null) {
                throw new IOException("fichier inaccessible");
            }
            sortie.write(call.getString("texte", "").getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            call.reject("écriture impossible", e);
            return;
        }
        reponse.put("enregistre", true);
        call.resolve(reponse);
    }

    // ⚠️ Rien n'est gardé quand Android met l'app en veille pendant que la
    // boîte est ouverte. Capacitor y rangerait le texte entier de l'appel, et
    // Android plante l'app au-delà d'environ 1 Mo d'état gardé (un fichier
    // exporté peut peser plusieurs Mo). Si Android tue l'app boîte ouverte, la
    // page redémarre de toute façon : l'export se relance.
    @Override
    protected Bundle saveInstanceState() {
        return null;
    }
}
