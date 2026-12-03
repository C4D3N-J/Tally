package app.tally.budget;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.io.IOException;

/** The daily Google Drive backup, run by WorkManager at the time chosen in Settings, whether or not Tally is open. */
public class BackupWorker extends Worker {
    public BackupWorker(@NonNull Context context, @NonNull WorkerParameters params) { super(context, params); }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        if (DriveBackup.prefs(c).getString("email", null) == null) return Result.success();   // signed out meanwhile
        try {
            DriveBackup.run(c, DriveBackup.token(c));
            return Result.success();
        } catch (DriveBackup.NeedsSignIn e) {
            return Result.success();   // needs the user; Settings shows "Sign in to Google again"
        } catch (IOException e) {
            return getRunAttemptCount() < 4 ? Result.retry() : Result.success();   // a bad connection: try again shortly
        } catch (Exception e) {
            return Result.success();   // recorded in lastError; tomorrow's run tries again
        }
    }
}
