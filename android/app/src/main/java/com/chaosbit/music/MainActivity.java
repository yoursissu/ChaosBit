package com.chaosbit.music;

import android.os.Bundle;
import android.content.Intent;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        registerPlugin(BackgroundAudioPlugin.class);
        checkAutoplay(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        checkAutoplay(intent);
    }

    private void checkAutoplay(Intent intent) {
        if (intent != null && intent.getBooleanExtra("chaosbit:autoplay", false)) {
            BackgroundAudioPlugin.autoplayRequested = true;
        }
    }
}
