package local.pea.preview;

/** Windowed FFT of one short PCM block; never retains microphone samples. */
final class InstrumentSpectrum {
    static final int SIZE=2048, BANDS=72, RATE=16000;
    static final class Result {
        final double[] bands;
        final double peakHz, peakDb;
        Result(double[] bands,double peakHz,double peakDb){this.bands=bands;this.peakHz=peakHz;this.peakDb=peakDb;}
    }
    static double edge(int i){return 31.25*Math.pow(256.0,i/(double)BANDS);}
    static Result analyze(short[] pcm){
        if(pcm.length!=SIZE)throw new IllegalArgumentException("FFT size");
        double[] re=new double[SIZE],im=new double[SIZE];
        double mean=0,windowSum=0;
        for(short v:pcm)mean+=v/32768.0;mean/=SIZE;
        for(int i=0;i<SIZE;i++){
            double w=.5-.5*Math.cos(2*Math.PI*i/(SIZE-1));
            re[i]=(pcm[i]/32768.0-mean)*w;windowSum+=w;
        }
        for(int i=1,j=0;i<SIZE;i++){
            int bit=SIZE>>1;
            for(; (j&bit)!=0;bit>>=1)j^=bit;
            j^=bit;
            if(i<j){double t=re[i];re[i]=re[j];re[j]=t;}
        }
        for(int len=2;len<=SIZE;len<<=1){
            double angle=-2*Math.PI/len,c=Math.cos(angle),s=Math.sin(angle);
            for(int i=0;i<SIZE;i+=len){
                double wr=1,wi=0;
                for(int j=0;j<len/2;j++){
                    int a=i+j,b=a+len/2;
                    double tr=wr*re[b]-wi*im[b],ti=wr*im[b]+wi*re[b];
                    re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;
                    double nr=wr*c-wi*s;wi=wr*s+wi*c;wr=nr;
                }
            }
        }
        double[] power=new double[SIZE/2+1];
        int peak=4;
        for(int i=0;i<power.length;i++){
            double a=Math.hypot(re[i],im[i])*(i==0||i==SIZE/2?1:2)/windowSum;
            power[i]=Math.max(-120,20*Math.log10(Math.max(1e-6,a)));
            if(i>=4&&i<SIZE/2&&power[i]>power[peak])peak=i;
        }
        double[] bands=new double[BANDS];
        for(int i=0;i<BANDS;i++){
            int lo=Math.max(1,(int)Math.ceil(edge(i)*SIZE/RATE));
            int hi=Math.min(SIZE/2,(int)Math.floor(edge(i+1)*SIZE/RATE));
            if(hi<lo)lo=hi=Math.min(SIZE/2,Math.max(1,(int)Math.round(Math.sqrt(edge(i)*edge(i+1))*SIZE/RATE)));
            double max=-120;for(int j=lo;j<=hi;j++)max=Math.max(max,power[j]);bands[i]=max;
        }
        double delta=0,d=power[peak-1]-2*power[peak]+power[peak+1];
        if(Math.abs(d)>1e-9)delta=Math.max(-.5,Math.min(.5,.5*(power[peak-1]-power[peak+1])/d));
        double hz=power[peak]>-75?(peak+delta)*RATE/SIZE:Double.NaN;
        return new Result(bands,hz,power[peak]);
    }
}
