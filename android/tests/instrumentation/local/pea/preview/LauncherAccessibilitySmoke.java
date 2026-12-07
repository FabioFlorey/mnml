package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.ContextThemeWrapper;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ScrollView;
import android.widget.TextView;

/** Real Android widget measurement, with test-scoped configuration contexts. */
final class LauncherAccessibilitySmoke {
    static void run(Instrumentation test){
        Bundle report=new Bundle();
        MainActivity activity=null;
        try{
            if(test.getTargetContext().getSystemService(android.app.KeyguardManager.class).isDeviceLocked()){
                report.putString("blocked","Device locked");
                test.finish(Activity.RESULT_CANCELED,report);return;
            }
            Intent intent=new Intent(Intent.ACTION_MAIN).setClassName(test.getTargetContext().getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity=(MainActivity)test.startActivitySync(intent);
            final MainActivity a=activity;
            int samples=NativeLauncherSmoke.read(test,()->{
                int count=0;
                for(String language:new String[]{"en","it"})for(float scale:new float[]{1f,1.5f,2f})for(int[] dimensions:new int[][]{{320,560},{560,280},{280,240}}){
                    Configuration config=new Configuration(a.getResources().getConfiguration());
                    config.fontScale=scale;config.screenWidthDp=dimensions[0];config.screenHeightDp=dimensions[1];
                    Context context=new ContextThemeWrapper(a.createConfigurationContext(config),a.getTheme());
                    NativeLauncher launcher=new NativeLauncher(a,new NativeLauncher.Actions(){public void open(String route){}public void changed(){}},context);
                    java.lang.reflect.Field field=NativeLauncher.class.getDeclaredField("language");field.setAccessible(true);field.set(launcher,language);
                    View root=launcher.build();
                    float density=context.getResources().getDisplayMetrics().density;
                    int width=Math.round(dimensions[0]*density),height=Math.round(dimensions[1]*density);
                    root.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));
                    root.layout(0,0,width,height);
                    int actions=inspect(root,Math.round(48*density),language+" "+scale+" "+dimensions[0]+"x"+dimensions[1]);
                    if(actions!=10)throw new AssertionError("Expected eight destinations and two controls, found "+actions);
                    ScrollView scroll=findScroll(root);
                    if(scroll==null)throw new AssertionError("Missing scroll container");
                    scroll.fullScroll(View.FOCUS_DOWN);
                    if(scroll.getChildAt(0).getHeight()>scroll.getHeight()&&scroll.getScrollY()==0){
                        scroll.scrollTo(0,scroll.getChildAt(0).getHeight());
                        if(scroll.getScrollY()==0)throw new AssertionError("Large launcher cannot scroll");
                    }
                    launcher.release();count++;
                }
                return count;
            });
            report.putInt("scaled_launcher_cases",samples);
            report.putString("scaled_text_touch_targets_labels_scroll","PASS");
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,report);}
        finally{if(activity!=null){MainActivity a=activity;test.runOnMainSync(a::finish);}}
    }
    private static int inspect(View v,int target,String label){
        int count=0;
        if(v.isClickable()&&v.getContentDescription()!=null){
            if(v.getMeasuredWidth()<target||v.getMeasuredHeight()<target)throw new AssertionError("Small target: "+label+" "+v.getContentDescription());
            count++;
        }
        if(v instanceof TextView){
            TextView t=(TextView)v;android.text.Layout layout=t.getLayout();
            if(layout==null||layout.getLineCount()==0)throw new AssertionError("Missing text layout: "+label);
            for(int i=0;i<layout.getLineCount();i++)if(layout.getEllipsisCount(i)!=0)throw new AssertionError("Clipped label: "+label+" "+t.getText());
            if(layout.getHeight()>t.getHeight()-t.getCompoundPaddingTop()-t.getCompoundPaddingBottom()+1)throw new AssertionError("Text height: "+label+" "+t.getText());
        }
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++)count+=inspect(g.getChildAt(i),target,label);}
        return count;
    }
    private static ScrollView findScroll(View v){
        if(v instanceof ScrollView)return (ScrollView)v;
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){ScrollView s=findScroll(g.getChildAt(i));if(s!=null)return s;}}
        return null;
    }
}
