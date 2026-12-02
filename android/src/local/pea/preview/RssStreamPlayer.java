package local.pea.preview;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.content.res.ColorStateList;
import androidx.media3.common.*;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.*;
import androidx.media3.exoplayer.drm.DefaultDrmSessionManagerProvider;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;

// Media3 unstable interfaces are encapsulated by this private adapter.
@androidx.annotation.OptIn(markerClass = UnstableApi.class)
final class RssStreamPlayer {
    private final Activity activity;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private Dialog dialog;
    private ExoPlayer player;
    private PlayerView surface;
    private OkHttpClient mediaHttp,drmHttp;
    private Control play;
    private SeekBar seek;
    private TextView time,status;
    private boolean dragging,italian;
    private int bg,fg,accent;
    private final Runnable tick=new Runnable(){public void run(){if(player!=null){update();ui.postDelayed(this,250);}}};
    RssStreamPlayer(Activity a){activity=a;}
    boolean open(){return dialog!=null;}
    String tr(String en,String it){return italian?it:en;}
    int dp(float x){return Math.round(x*activity.getResources().getDisplayMetrics().density);}
    void start(String url,String kind,String license,String title,int background,int foreground,int highlight,boolean it,Runnable onClose)throws Exception{
        close();
        androidx.media3.common.util.Log.setLogLevel(androidx.media3.common.util.Log.LOG_LEVEL_WARNING);
        StreamNetwork.validate(HttpUrl.parse(url),true);
        if(!license.isEmpty())StreamNetwork.validate(HttpUrl.parse(license),true);
        bg=background;fg=foreground;accent=highlight;italian=it;
        mediaHttp=StreamNetwork.client(false);drmHttp=StreamNetwork.client(true);
        OkHttpDataSource.Factory source=new OkHttpDataSource.Factory(mediaHttp).setUserAgent("mnml/0.99");
        DefaultDrmSessionManagerProvider drm=new DefaultDrmSessionManagerProvider();
        drm.setDrmHttpDataSourceFactory(new OkHttpDataSource.Factory(drmHttp).setUserAgent("mnml/0.99"));
        DefaultMediaSourceFactory factory=new DefaultMediaSourceFactory(source).setDrmSessionManagerProvider(drm);
        player=new ExoPlayer.Builder(activity).setMediaSourceFactory(factory).setLoadControl(new DefaultLoadControl.Builder().setBufferDurationsMs(10000,30000,1000,2000).setTargetBufferBytes(32*1024*1024).build()).build();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),true);
        MediaItem.Builder item=new MediaItem.Builder().setUri(url).setMimeType(kind.equals("hls")?MimeTypes.APPLICATION_M3U8:MimeTypes.APPLICATION_MPD);
        if(!license.isEmpty())item.setDrmConfiguration(new MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID).setLicenseUri(license).setForceDefaultLicenseUri(true).build());
        player.setMediaItem(item.build());
        Dialog d=new Dialog(activity,android.R.style.Theme_Material_NoActionBar);dialog=d;
        d.getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(bg));
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if(!license.isEmpty())d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout root=new LinearLayout(activity);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(bg);root.setPadding(dp(12),0,dp(12),dp(8));
        LinearLayout head=new LinearLayout(activity);head.setGravity(Gravity.CENTER_VERTICAL);
        head.addView(new Control("back",tr("Back","Indietro"),this::close),new LinearLayout.LayoutParams(dp(48),dp(48)));
        TextView heading=text(title.isEmpty()?kind.toUpperCase(java.util.Locale.ROOT):title,15);heading.setSingleLine(true);heading.setEllipsize(android.text.TextUtils.TruncateAt.END);
        head.addView(heading,new LinearLayout.LayoutParams(0,dp(48),1));heading.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(head,new LinearLayout.LayoutParams(-1,dp(48)));
        surface=new PlayerView(activity);surface.setUseController(false);surface.setShutterBackgroundColor(bg);surface.setBackgroundColor(bg);if(!license.isEmpty()&&surface.getVideoSurfaceView() instanceof SurfaceView)((SurfaceView)surface.getVideoSurfaceView()).setSecure(true);surface.setPlayer(player);
        root.addView(surface,new LinearLayout.LayoutParams(-1,0,1));
        status=text("",12);root.addView(status,new LinearLayout.LayoutParams(-1,-2));status.setVisibility(View.GONE);
        LinearLayout controls=new LinearLayout(activity);controls.setGravity(Gravity.CENTER_VERTICAL);
        play=new Control("play",tr("Play","Riproduci"),()->{if(player==null)return;if(player.getPlayerError()!=null)player.prepare();if(player.getPlaybackState()==Player.STATE_ENDED)player.seekToDefaultPosition();if(player.isPlaying()||player.getPlayWhenReady())player.pause();else player.play();update();});
        Control stop=new Control("stop",tr("Stop","Ferma"),()->{if(player!=null){player.pause();player.seekToDefaultPosition();update();}});
        controls.addView(play,new LinearLayout.LayoutParams(dp(48),dp(48)));controls.addView(stop,new LinearLayout.LayoutParams(dp(48),dp(48)));
        seek=new SeekBar(activity);seek.setMax(1000);seek.setProgressTintList(ColorStateList.valueOf(accent));seek.setThumbTintList(ColorStateList.valueOf(accent));seek.setProgressBackgroundTintList(ColorStateList.valueOf(fg&0x55ffffff));seek.setContentDescription(tr("Seek","Posizione"));
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){dragging=true;}
            public void onProgressChanged(SeekBar s,int progress,boolean user){if(user&&player!=null&&player.isCurrentMediaItemSeekable()&&player.getDuration()>0)time.setText(clock(player.getDuration()*progress/1000));}
            public void onStopTrackingTouch(SeekBar s){if(player!=null&&player.isCurrentMediaItemSeekable()&&player.getDuration()>0)player.seekTo(player.getDuration()*s.getProgress()/1000);dragging=false;update();}
        });
        controls.addView(seek,new LinearLayout.LayoutParams(0,dp(48),1));time=text("0:00",12);controls.addView(time,new LinearLayout.LayoutParams(-2,-2));
        root.addView(controls,new LinearLayout.LayoutParams(-1,dp(48)));
        d.setContentView(root);d.setOnDismissListener(ignored->{if(dialog==d){dialog=null;release();onClose.run();}});
        player.addListener(new Player.Listener(){
            @Override public void onPlaybackStateChanged(int state){if(dialog!=d)return;status.setVisibility(state==Player.STATE_BUFFERING?View.VISIBLE:View.GONE);status.setText(tr("Loading","Caricamento"));update();}
            @Override public void onIsPlayingChanged(boolean playing){if(dialog==d)update();}
            @Override public void onPlayerError(PlaybackException error){if(dialog!=d)return;status.setVisibility(View.VISIBLE);status.setText(error.errorCode>=6000&&error.errorCode<7000?tr("DRM license unavailable","Licenza DRM non disponibile"):tr("Stream unavailable","Stream non disponibile"));update();}
        });
        d.show();d.getWindow().setLayout(-1,-1);player.prepare();player.play();ui.post(tick);
    }
    TextView text(String value,int sp){TextView t=new TextView(activity);t.setText(value);t.setTextSize(sp);t.setTextColor(fg);t.setTypeface(Typeface.MONOSPACE);return t;}
    String clock(long ms){long s=Math.max(0,ms/1000);return String.format(java.util.Locale.ROOT,"%d:%02d",s/60,s%60);}
    void update(){if(player==null||play==null)return;boolean playing=player.getPlayWhenReady()&&player.getPlaybackState()!=Player.STATE_ENDED&&player.getPlayerError()==null;
        play.glyph=playing?"pause":"play";play.setContentDescription(playing?tr("Pause","Pausa"):tr("Play","Riproduci"));play.invalidate();
        long duration=player.getDuration(),position=player.getCurrentPosition();
        seek.setEnabled(player.isCurrentMediaItemSeekable()&&duration>0);
        if(!dragging){seek.setProgress(duration>0?(int)Math.min(1000,position*1000/duration):0);time.setText(player.isCurrentMediaItemLive()?"LIVE":clock(position)+(duration>0?" / "+clock(duration):""));}
    }
    void close(){Dialog d=dialog;if(d!=null){dialog=null;d.dismiss();}release();}
    private void release(){
        ui.removeCallbacks(tick);
        if(surface!=null){surface.setPlayer(null);surface=null;}
        if(player!=null){player.release();player=null;}
        OkHttpClient media=mediaHttp,drm=drmHttp;mediaHttp=null;drmHttp=null;
        if(media!=null||drm!=null)new Thread(()->{
            for(OkHttpClient client:new OkHttpClient[]{media,drm})if(client!=null){
                try{client.dispatcher().cancelAll();client.connectionPool().evictAll();}catch(RuntimeException ignored){}
            }
        },"mnml-stream-cleanup").start();
        play=null;seek=null;time=null;status=null;dragging=false;
    }
    final class Control extends View{
        String glyph;final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path triangle=new Path(),arrow=new Path();
        Control(String g,String label,Runnable action){
            super(activity);glyph=g;setContentDescription(label);setFocusable(true);setClickable(true);setOnClickListener(v->action.run());
            triangle.moveTo(-6,-9);triangle.lineTo(9,0);triangle.lineTo(-6,9);triangle.close();
            arrow.moveTo(2,-8);arrow.lineTo(-6,0);arrow.lineTo(2,8);
        }
        @Override public CharSequence getAccessibilityClassName(){return "android.widget.Button";}
        @Override protected void onDraw(Canvas c){super.onDraw(c);c.save();c.translate(getWidth()/2f,getHeight()/2f);float density=getResources().getDisplayMetrics().density;c.scale(density,density);p.setColor(isPressed()?accent:fg);p.setStyle(Paint.Style.FILL);
            if(glyph.equals("play")){c.drawPath(triangle,p);}
            else if(glyph.equals("pause")){c.drawRect(-7,-8,-2,8,p);c.drawRect(2,-8,7,8,p);}
            else if(glyph.equals("stop"))c.drawRect(-7,-7,7,7,p);
            else {p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1.7f);c.drawPath(arrow,p);c.drawLine(-6,0,9,0,p);}
            c.restore();}
    }
}
