package app.bunyan.residential;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.install.model.UpdateAvailability;

/** Read update eligibility from Google Play; never start a forced update flow. */
@CapacitorPlugin(name = "PlayStoreUpdates")
public class PlayStoreUpdatesPlugin extends Plugin {
    @PluginMethod public void check(PluginCall call) {
        try {
            AppUpdateManagerFactory.create(getContext()).getAppUpdateInfo()
                .addOnSuccessListener(info -> {
                    int state = info.updateAvailability();
                    if (state == UpdateAvailability.UNKNOWN) {
                        call.reject("Google Play update status unavailable");
                        return;
                    }
                    boolean available = state == UpdateAvailability.UPDATE_AVAILABLE;
                    JSObject result = new JSObject().put("available", available);
                    if (available) result.put("versionCode", info.availableVersionCode());
                    call.resolve(result);
                })
                .addOnFailureListener(error -> call.reject("Google Play update check unavailable"));
        } catch (Exception error) {
            call.reject("Google Play update check unavailable");
        }
    }

    @PluginMethod public void openStore(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String packageName = getContext().getPackageName();
            Intent market = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName));
            market.setPackage("com.android.vending");
            try {
                getActivity().startActivity(market);
                call.resolve();
            } catch (ActivityNotFoundException error) {
                try {
                    getActivity().startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://play.google.com/store/apps/details?id=" + packageName)));
                    call.resolve();
                } catch (Exception fallbackError) {
                    call.reject("Google Play could not be opened");
                }
            } catch (Exception error) {
                call.reject("Google Play could not be opened");
            }
        });
    }
}
