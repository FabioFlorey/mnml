package local.pea.preview;

public final class ShakeDetectorTest {
    static void expect(boolean v,boolean wanted,String msg){if(v!=wanted)throw new AssertionError(msg);}
    public static void main(String[] args){
        ShakeDetector d=new ShakeDetector();
        for(int i=0;i<100;i++)expect(d.sample(i*20,0,9.81,0),false,"Gravity is not shaking");
        expect(d.sample(2200,20,0,0),false,"First peak");
        expect(d.sample(2240,20,0,0),false,"Debounce peak");
        expect(d.sample(2350,-21,0,0),true,"Second peak");
        if(Math.abs(d.strength()-(Math.hypot(21,9.81)/9.80665+.6))>1e-8)throw new AssertionError("Peak magnitude");
        expect(d.sample(2500,21,0,0),false,"Cooldown");
        expect(d.sample(2650,-21,0,0),true,"Continuing shake emits another impulse");
        expect(d.sample(4100,21,0,0),false,"New shake begins");
        expect(d.sample(4250,-21,0,0),true,"New shake detected");
        expect(d.sample(6000,Double.NaN,0,0),false,"Invalid sensor sample");
        expect(d.sample(6100,21,0,0),false,"First separated peak");
        expect(d.sample(7000,-21,0,0),false,"Old peak expired");
        ShakeDetector strong=new ShakeDetector();
        strong.gravity(0,0,9.80665,0);
        expect(strong.sample(100,20,0,0),false,"First peak");
        expect(strong.sample(130,44,0,0),false,"High sample inside peak debounce");
        expect(strong.sample(250,23,0,0),true,"Second peak");
        if(Math.abs(strong.strength()-(Math.hypot(44,9.80665)/9.80665+.6))>1e-8)throw new AssertionError("Strongest sample preserved");
        ShakeDetector right=new ShakeDetector();
        right.sample(0,0,9.80665,0);
        right.sample(100,28,9.80665,0);
        expect(right.sample(250,-24,9.80665,0),true,"Directional shake");
        if(right.x()<.99||Math.abs(right.y())>.01)throw new AssertionError("Gravity-corrected right vector");
        ShakeDetector left=new ShakeDetector();
        left.sample(0,0,9.80665,0);
        left.sample(100,-28,9.80665,0);
        expect(left.sample(250,24,9.80665,0),true,"Reverse shake");
        if(left.x()>-.99)throw new AssertionError("Left vector");
        // Equivalent screen-relative motion with gravity pointing in different
        // device directions, including upright, face-up and face-down.
        double reference=-1;
        for(double[] gravity:new double[][]{{0,9.80665,0},{0,0,9.80665},{0,0,-9.80665},{9.80665,0,0},{-9.80665,0,0}}){
            ShakeDetector pose=new ShakeDetector();
            pose.gravity(0,gravity[0],gravity[1],gravity[2]);
            expect(pose.sample(10,gravity[0]+22,gravity[1],gravity[2]),false,"First peak");
            pose.gravity(110,gravity[0],gravity[1],gravity[2]);
            expect(pose.sample(120,gravity[0]-19,gravity[1],gravity[2]),true,"Second peak");
            if(reference<0)reference=pose.strength();
            if(Math.abs(reference-pose.strength())>1e-8||Math.abs(pose.x()-1)>1e-8||Math.abs(pose.y())>1e-8||Math.abs(pose.z())>1e-8)throw new AssertionError("Pose invariant");
        }
        double[][] rights={{1,0,0},{0,1,0},{-1,0,0},{0,-1,0}};
        for(int r=0;r<4;r++){
            double[] v=ShakeDetector.screenVector(rights[r][0],rights[r][1],rights[r][2],r);
            if(v[0]!=1||v[1]!=0||v[2]!=0)throw new AssertionError("Display rotation "+r);
        }
        ShakeDetector sustained=new ShakeDetector();
        sustained.gravity(0,0,0,9.80665);
        int events=0;
        for(int i=1;i<=30;i++){
            int t=i*120;
            sustained.gravity(t,0,0,9.80665);
            if(sustained.sample(t,(i%2==0?1:-1)*21,0,9.80665))events++;
        }
        if(events<12||events>15)throw new AssertionError("Continuous shake pulses: "+events);
        for(int i=31;i<=45;i++){
            int t=i*120;sustained.gravity(t,0,0,9.80665);
            expect(sustained.sample(t,0,0,9.80665),false,"Quiet motion emits no impulse");
        }
        expect(sustained.sample(5600,22,0,9.80665),false,"Require new gesture after quiet");
        System.out.println("PASS: gravity-free strength and direction across five phone poses, four screen rotations and sustained shaking");
    }
}
