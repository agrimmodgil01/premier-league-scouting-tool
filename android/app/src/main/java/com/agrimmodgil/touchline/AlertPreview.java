package com.agrimmodgil.touchline;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.webkit.JavaScriptReplyProxy;
import java.io.IOException;

/** Activity-owned playback. No notification, schedule or match subscription is created. */
final class AlertPreview {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable timeout=this::stop;
    private MediaPlayer current;
    private JavaScriptReplyProxy listener;
    private int request;

    void play(Context context,String event,int token,JavaScriptReplyProxy reply) {
        stop();
        boolean allowed="DEFAULT".equals(event);
        for (MatchAlerts.MatchSound sound:MatchAlerts.MatchSound.values()) {
            if (sound.event.equals(event)) allowed=true;
        }
        if (!allowed) return;
        listener=reply;
        request=token;
        try {
            NotificationManager manager=context.getSystemService(NotificationManager.class);
            if (manager.getNotificationChannel(MatchAlerts.CHANNEL)==null) MatchAlerts.ensureChannels(context);
            String id=MatchAlerts.eventChannel(context,manager,event);
            NotificationChannel channel=manager.getNotificationChannel(id);
            Uri sound=channel==null?null:channel.getSound();
            if (sound==null || channel.getImportance()<NotificationManager.IMPORTANCE_DEFAULT) {
                finish("silent");
                return;
            }
            AudioManager audio=context.getSystemService(AudioManager.class);
            if (audio.getRingerMode()!=AudioManager.RINGER_MODE_NORMAL ||
                    audio.getStreamVolume(AudioManager.STREAM_NOTIFICATION)==0) {
                finish("muted");
                return;
            }
            MediaPlayer player=new MediaPlayer();
            current=player;
            AudioAttributes attributes=channel.getAudioAttributes();
            player.setAudioAttributes(attributes!=null?attributes:new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            player.setOnPreparedListener(p->{
                if (current!=p) return;
                try { p.start(); } catch (IllegalStateException ex) { finish("error"); }
            });
            player.setOnCompletionListener(p->{if (current==p) stop();});
            player.setOnErrorListener((p,what,extra)->{
                if (current==p) finish("error");
                return true;
            });
            // Only resolve Android's saved channel URI, never a URL from the web page.
            player.setDataSource(context,sound);
            player.prepareAsync();
            handler.postDelayed(timeout,10000);
        } catch (IOException | RuntimeException ex) {
            finish("error");
        }
    }

    void stop() {
        finish("done");
    }

    private void finish(String status) {
        handler.removeCallbacks(timeout);
        if (current!=null) {
            current.release();
            current=null;
        }
        if (listener!=null) {
            listener.postMessage("preview:"+request+":"+status);
            listener=null;
        }
    }
}
