package com.nakulcreations.catos;

import android.app.Activity;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.ActivityResult;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * A newer CAT OS on Google Play is installed before the app is used (owner, 2026-12-04: "update the app first and then
 * use"). Play's immediate in-app update shows its own full-screen update and restarts the app when it is done.
 * Offline, not installed from Play, or nothing newer: Play says nothing and the app opens as always (the offline
 * promise holds). Backing out of the update closes the app; if the update itself fails, the app opens rather than
 * leaving the learner stuck. Checked on every resume, so an update left half way is picked up again.
 */
final class Updates {
    private final AppUpdateManager manager;
    private final ActivityResultLauncher<IntentSenderRequest> launcher;

    /** Call from onCreate (the result launcher must be registered before the activity starts). */
    Updates(ComponentActivity a) {
        manager = AppUpdateManagerFactory.create(a);
        launcher = a.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), r -> {
            if (r.getResultCode() == Activity.RESULT_CANCELED) a.finish();
            // RESULT_OK: Play restarts the app on the new version. RESULT_IN_APP_UPDATE_FAILED: open as always.
            else if (r.getResultCode() == ActivityResult.RESULT_IN_APP_UPDATE_FAILED) { /* carry on */ }
        });
    }

    void check() {
        manager.getAppUpdateInfo().addOnSuccessListener(info -> {
            int availability = info.updateAvailability();
            boolean go = availability == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
                || (availability == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
            if (!go) return;
            try { manager.startUpdateFlowForResult(info, launcher, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build()); }
            catch (RuntimeException ignored) { /* Play could not show it: the app opens */ }
        });
    }
}
