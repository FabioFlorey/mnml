package local.pea.preview;

/** Detect two linear-acceleration peaks, independent of the direction of gravity. */
final class ShakeDetector {
    private static final double G=9.80665;
    private long lastPeak=Long.MIN_VALUE,lastShake=Long.MIN_VALUE,gravityTime=Long.MIN_VALUE;
    private int peaks;
    private double peakG,strength,gx,gy,gz,px,py,pz,dx,dy,dz;
    private boolean calibrated;
    double x(){return dx;} double y(){return dy;} double z(){return dz;}
    double strength(){return strength;}
    void gravity(long millis,double x,double y,double z){
        double g=Math.hypot(Math.hypot(x,y),z)/G;
        if(!Double.isFinite(g)||g<.65||g>1.35)return;
        gx=x;gy=y;gz=z;calibrated=true;gravityTime=millis;
    }
    static double[] screenVector(double x,double y,double z,int rotation){
        switch(rotation){
            case 1:return new double[]{y,x,z};
            case 2:return new double[]{-x,y,z};
            case 3:return new double[]{-y,-x,z};
            default:return new double[]{x,-y,z};
        }
    }
    boolean sample(long millis,double x,double y,double z){
        double rawG=Math.hypot(Math.hypot(x,y),z)/G;
        if(!Double.isFinite(rawG))return false;
        // Prefer Android's fused gravity sensor. A low-pass estimate is
        // only a fallback on devices without a recent gravity reading.
        boolean fresh=gravityTime!=Long.MIN_VALUE&&Math.abs(millis-gravityTime)<=250;
        if(!fresh&&rawG>=.65&&rawG<=1.35){
            double a=calibrated?.12:1;
            gx+=a*(x-gx);gy+=a*(y-gy);gz+=a*(z-gz);calibrated=true;
        }
        if(!calibrated)return false;
        x-=gx;y-=gy;z-=gz;
        double g=Math.hypot(Math.hypot(x,y),z)/G;
        boolean active=lastShake!=Long.MIN_VALUE&&millis>=lastShake&&millis-lastShake<=650;
        if(g<(active?.65:1.2))return false;
        if(lastPeak==Long.MIN_VALUE||millis<lastPeak||millis-lastPeak>550){peaks=0;peakG=0;}
        if(g>peakG){peakG=g;px=x;py=y;pz=z;}
        if(lastPeak!=Long.MIN_VALUE&&millis>=lastPeak&&millis-lastPeak<75)return false;
        lastPeak=millis;
        if(++peaks<2&&!active)return false;
        if(lastShake!=Long.MIN_VALUE&&millis-lastShake<160)return false;
        // Map the new linear threshold to the existing launch-scale range.
        strength=peakG+.6;
        double norm=Math.hypot(Math.hypot(px,py),pz);
        dx=px/norm;dy=py/norm;dz=pz/norm;
        peakG=0;peaks=0;lastShake=millis;return true;
    }
}
