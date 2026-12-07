package local.pea.preview;
public final class RendererRecoveryPlanTest {
    private static void check(String in,long before,long now,String route,boolean terminal){
        RendererRecoveryPlan plan=RendererRecoveryPlan.decide(in,before,now);
        if(!route.equals(plan.route)||terminal!=plan.terminal)throw new AssertionError(in);
    }
    public static void main(String[] args){
        check("/games/",0,100,"/games/",false);
        check("/planner/edit/?id=fixture",0,100,"/planner/",false);
        check("/tools/#communicator",0,100,"/tools/",false);
        check("/media/#video",0,100,"/media/",false);
        check("/nfc/?mode=write",0,100,"/nfc/",false);
        check("/rss/article/?id=5",0,100,"/rss/article/?id=5",false);
        check("/codes/",100,101,"/",false);
        check("/",100,102,"/",true);
        check("/games/",100,30100,"/games/",false);
        check("//outside.example",0,100,"/",false);
        String[][] recreation={{"/planner/edit/?capture=1","/planner/"},{"/rss/article/?id=5&alert=private","/rss/"},
            {"/tools/#communicator","/tools/"},{"/media/#video","/media/"},{"/nfc/?mode=write","/nfc/"},
            {"/games/tetris/","/games/"},{"/rss/search/?q=private","/rss/search/"},{"/settings/#appearance","/settings/"},
            {"//external.invalid","/"}};
        for(String[] pair:recreation)if(!pair[1].equals(RendererRecoveryPlan.recreationRoute(pair[0])))throw new AssertionError(pair[0]);
        System.out.println("PASS: safe renderer routes, repeated-failure fallback, terminal retry and expiry");
    }
}
