package local.pea.preview;

import java.util.Arrays;

/** Spatially localized luminance change detector; no image data retained. */
final class MorseOptical {
    static final int COLS=12,ROWS=9,N=COLS*ROWS;
    final double[] base=new double[N],noise=new double[N],delta=new double[N],sort=new double[N];
    final MorseCode.Decoder decoder=new MorseCode.Decoder();
    boolean signal,candidate;
    int count,selected=-1,frames;
    long candidateAt,highAt;
    double level,threshold;
    void sample(double[] tiles,long now){
        if(frames++==0){System.arraycopy(tiles,0,base,0,N);Arrays.fill(noise,1);return;}
        if(frames<=12){
            for(int i=0;i<N;i++){double d=tiles[i]-base[i];base[i]+=.3*d;noise[i]=.8*noise[i]+.2*Math.abs(d);}
            return;
        }
        for(int i=0;i<N;i++)sort[i]=delta[i]=tiles[i]-base[i];
        Arrays.sort(sort);
        double common=sort[N/2],best=0,bestThreshold=4;int bestIndex=-1;
        // A small flashlight spot can be detected even against a bright
        // window. Subtract the median change from each local tile.
        for(int i=0;i<N;i++){
            double contrast=delta[i]-common;
            double gate=Math.max(3.0,noise[i]*4+1.5);
            if(base[i]>=247)continue;
            double score=contrast/gate;
            if(score>best){best=score;bestIndex=i;bestThreshold=gate;}
        }
        // A nearby torch may illuminate the entire frame; use a separate
        // whole-frame gate, but still reject gradual exposure drift.
        double globalGate=7.0;
        boolean global=common/globalGate>best;
        if(global){best=common/globalGate;bestIndex=-2;bestThreshold=globalGate;}
        if(signal||candidate){
            if(selected==-2){best=common/globalGate;bestThreshold=globalGate;}
            else if(selected>=0){bestThreshold=Math.max(3.0,noise[selected]*4+1.5);best=(delta[selected]-common)/bestThreshold;}
        }
        threshold=bestThreshold;
        level=Math.max(0,Math.min(1,best/4));
        boolean high=best>(signal?.48:1.0);
        if(!candidate&&!signal&&high)selected=bestIndex;
        if(candidate!=high){candidate=high;candidateAt=now;count=1;}else count++;
        if(candidate!=signal&&count>=2){
            signal=candidate;decoder.sample(signal,candidateAt);
            if(signal)highAt=candidateAt;else selected=-1;
        }else if(candidate==signal)decoder.sample(signal,now);
        // A permanently switched-on lamp is not a dash. Relearn after
        // an invalid pulse instead of getting stuck at a stale baseline.
        if(signal&&now-highAt>MorseCode.UNIT*4.5){
            decoder.sample(false,now);signal=candidate=false;selected=-1;count=0;
            System.arraycopy(tiles,0,base,0,N);Arrays.fill(noise,1);return;
        }
        for(int i=0;i<N;i++){
            double d=delta[i];
            boolean hold=(signal||candidate)&&(selected==-2||i==selected||d>common+3);
            if(!hold){
                base[i]+=(Math.abs(d)>12?.12:.035)*d;
                noise[i]=Math.max(.35,.96*noise[i]+.04*Math.min(12,Math.abs(d-common)));
            }
        }
    }
}
