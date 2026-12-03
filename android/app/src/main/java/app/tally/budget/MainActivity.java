package app.tally.budget;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DriveBackupPlugin.class);   // Google Drive backups (our own plugin, in this package)
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
