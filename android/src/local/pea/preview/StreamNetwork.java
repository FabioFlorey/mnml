package local.pea.preview;

import java.net.*;
import java.util.*;
import java.io.IOException;
import okhttp3.*;

/** Public HTTP(S) only. DNS results are supplied directly to the player. */
final class StreamNetwork {
    static boolean publicAddress(InetAddress ip){
        if(ip.isAnyLocalAddress()||ip.isLoopbackAddress()||ip.isLinkLocalAddress()||ip.isSiteLocalAddress()||ip.isMulticastAddress())return false;
        byte[] b=ip.getAddress();int a=b[0]&255,c=b[1]&255,d=b[2]&255;
        if(b.length==4){
            return !(a==0||a==10||a==127||a>=224||a==169&&c==254||a==172&&c>=16&&c<=31||a==192&&(c==168||c==0||c==2||c==88&&d==99)||a==100&&c>=64&&c<=127||a==198&&(c==18||c==19||c==51&&d==100)||a==203&&c==0&&d==113);
        }
        return b.length==16&&(a&224)==32&&!(a==0x20&&c==1&&(d<2||d==0x0d&&(b[3]&255)==0xb8))&&!(a==0x20&&c==2)&&!(a==0x3f&&c==0xff);
    }
    static void validate(HttpUrl u,boolean tls)throws IOException{
        if(u==null||tls&&!u.isHttps()||!u.username().isEmpty()||!u.password().isEmpty()||u.fragment()!=null||u.port()!=(u.isHttps()?443:80)||u.toString().length()>8192)throw new IOException("Invalid stream URL");
        String host=u.host().toLowerCase(Locale.ROOT);
        if(host.equals("localhost")||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||host.endsWith(".home.arpa"))throw new IOException("Non-public stream");
        if(host.indexOf(':')>=0||host.matches("[0-9.]+")){
            if(!publicAddress(InetAddress.getByName(host)))throw new IOException("Non-public stream");
        }
    }
    static OkHttpClient client(boolean license){
        return new OkHttpClient.Builder().proxy(Proxy.NO_PROXY).cookieJar(CookieJar.NO_COOKIES)
            .dns(host->{List<InetAddress> addresses=Dns.SYSTEM.lookup(host);if(addresses.isEmpty())throw new UnknownHostException();for(InetAddress ip:addresses)if(!publicAddress(ip))throw new UnknownHostException("Non-public stream");return addresses;})
            .followRedirects(false).followSslRedirects(false)
            .connectTimeout(10,java.util.concurrent.TimeUnit.SECONDS).readTimeout(20,java.util.concurrent.TimeUnit.SECONDS)
             .addInterceptor(chain->{
                Request request=chain.request();
                for(int redirects=0;redirects<6;redirects++){
                    validate(request.url(),true);
                    Response response=chain.proceed(request);
                    if(license||!response.isRedirect())return response;
                    String location=response.header("Location");HttpUrl next=location==null?null:request.url().resolve(location);
                    response.close();validate(next,true);
                    if(!request.method().equals("GET")&&!request.method().equals("HEAD"))throw new IOException("Unexpected redirect");
                    request=request.newBuilder().url(next).build();
                }
                throw new IOException("Too many redirects");
            })
            .addNetworkInterceptor(chain->{validate(chain.request().url(),true);if(!publicAddress(chain.connection().socket().getInetAddress()))throw new IOException("Non-public stream");return chain.proceed(chain.request());})
            .build();
    }
}
