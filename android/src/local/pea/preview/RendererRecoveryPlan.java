package local.pea.preview;

/** Safe route and bounded crash-loop policy, independent of Android widgets. */
final class RendererRecoveryPlan {
    final String route;
    final boolean terminal;
    private RendererRecoveryPlan(String route,boolean terminal){this.route=route;this.terminal=terminal;}
    // Ordinary recreation may restore navigation, never form input, a
    // search query, a selected volatile tool or a notification token.
    static String recreationRoute(String last){
        if(last==null||!last.startsWith("/")||last.startsWith("//"))return "/";
        String path=last.split("[?#]",2)[0];
        if("/planner/edit/".equals(path))return "/planner/";
        if("/rss/article/".equals(path)||"/rss/category/".equals(path))return "/rss/";
        if("/games/tetris/".equals(path)||"/games/projections/".equals(path)||"/games/chance/".equals(path))return "/games/";
        return path;
    }
    static RendererRecoveryPlan decide(String last,long previous,long now){
        String route=last==null||!last.startsWith("/")||last.startsWith("//")?"/":last;
        // Never restore an unsaved editor, volatile communicator, media edit
        // or NFC session. Only their safe collection/root routes may reopen.
        if(route.startsWith("/planner/edit/"))route="/planner/";
        if(route.startsWith("/tools/")||route.startsWith("/media/")||route.startsWith("/nfc/"))route=route.split("[?#]",2)[0];
        boolean repeated=previous>0&&now>=previous&&now-previous<30000;
        boolean terminal=repeated&&"/".equals(route);
        return new RendererRecoveryPlan(repeated?"/":route,terminal);
    }
}
