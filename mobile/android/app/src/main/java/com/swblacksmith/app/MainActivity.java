package com.swblacksmith.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

// La coquille de l'application Android (docs/02-app/mobile/) : Capacitor
// affiche le build du site dans une WebView. Tout ce qui est propre à Android
// tient dans ce paquet ; la page n'en sait que src/lib/mobile.ts.
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Avant `super.onCreate`, qui construit le pont avec les plugins déclarés.
        registerPlugin(FichiersPlugin.class);
        registerPlugin(MiseAJourPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Le bouton et le geste « retour » : la page précédente de l'app (elle
        // navigue par `location.hash`, donc par l'historique de la WebView).
        // Sans page précédente, l'app passe à l'arrière-plan sans se fermer :
        // ce qui n'est pas gardé (« Garder mes données ») survit au retour.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        WebView vue = getBridge().getWebView();
                        if (vue.canGoBack()) {
                            vue.goBack();
                        } else {
                            moveTaskToBack(true);
                        }
                    }
                }
            );
    }
}
