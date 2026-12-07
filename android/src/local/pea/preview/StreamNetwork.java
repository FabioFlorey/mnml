package local.pea.preview;

import java.net.*;
import java.util.*;
import java.io.IOException;
import okhttp3.*;

/** Public HTTP(S) only. DNS results are supplied directly to the player. */
final class StreamNetwork {
    static boolean publicAddress(InetAddress ip){
        return (!(ip instanceof Inet6Address)||((Inet6Address)ip).getScopeId()==0)&&NetworkPolicy.publicAddress(ip.getAddress());
    }
    static void validate(HttpUrl u,boolean tls)throws IOException{
        if(u==null||tls&&!u.isHttps()||!u.username().isEmpty()||!u.password().isEmpty()||u.fragment()!=null||u.port()!=(u.isHttps()?443:80)||u.toString().length()>8192)throw new IOException("Invalid stream URL");
        String host=u.host().toLowerCase(Locale.ROOT);
        if(!NetworkPolicy.publicHost(host)||host.indexOf('%')>=0)throw new IOException("Non-public stream");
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
