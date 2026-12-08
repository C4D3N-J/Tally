package app.tally.budget;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import static androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK;
import static androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL;

/**
 * Fingerprint unlock (see src/lock.js). Android's own prompt: a fingerprint (or face), with the phone's PIN, pattern
 * or password as the way in if that doesn't work. From JS: status, authenticate.
 */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {
    /** Weak + device credential is the one combination that works on every Android version Tally runs on (8+). */
    private static final int ALLOWED = BIOMETRIC_WEAK | DEVICE_CREDENTIAL;

    /** { available: can it lock at all (a fingerprint, face or screen lock is set up), fingerprint: a fingerprint or
     *  face is enrolled, reason: why not, when it can't } */
    @PluginMethod
    public void status(PluginCall call) {
        BiometricManager m = BiometricManager.from(getContext());
        int any = m.canAuthenticate(ALLOWED), bio = m.canAuthenticate(BIOMETRIC_WEAK);
        JSObject r = new JSObject();
        r.put("available", any == BiometricManager.BIOMETRIC_SUCCESS);
        r.put("fingerprint", bio == BiometricManager.BIOMETRIC_SUCCESS);
        r.put("reason", reason(any));
        call.resolve(r);
    }

    /** Show the prompt. Resolves when it's you; rejects with code "cancel", "lockout" or "error". */
    @PluginMethod
    public void authenticate(PluginCall call) {
        String title = call.getString("title", "Unlock Tally");
        String subtitle = call.getString("subtitle", "Use your fingerprint");
        getActivity().runOnUiThread(() -> {
            try {
                BiometricPrompt prompt = new BiometricPrompt((FragmentActivity) getActivity(), ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            JSObject r = new JSObject();
                            r.put("ok", true);
                            call.resolve(r);
                        }

                        @Override
                        public void onAuthenticationError(int code, CharSequence msg) {
                            String kind = code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_CANCELED
                                || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON ? "cancel"
                                : code == BiometricPrompt.ERROR_LOCKOUT || code == BiometricPrompt.ERROR_LOCKOUT_PERMANENT ? "lockout" : "error";
                            call.reject(String.valueOf(msg), kind);
                        }
                        // onAuthenticationFailed (a finger it doesn't know): the prompt says so and stays open
                    });
                BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setAllowedAuthenticators(ALLOWED)
                    .setConfirmationRequired(false)
                    .build();
                prompt.authenticate(info);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Couldn't show the fingerprint prompt", "error");
            }
        });
    }

    private static String reason(int code) {
        switch (code) {
            case BiometricManager.BIOMETRIC_SUCCESS: return "";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "Set up a fingerprint or a screen lock in your phone's settings first.";
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "This phone's fingerprint reader isn't available right now.";
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED: return "Your phone needs a security update first.";
            default: return "Fingerprint unlock isn't available on this phone.";
        }
    }
}
