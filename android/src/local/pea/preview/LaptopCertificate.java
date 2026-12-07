package local.pea.preview;

import java.io.*;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.*;
import java.security.cert.X509Certificate;
import java.math.BigInteger;
import java.util.*;
import javax.security.auth.x500.X500Principal;
import org.bouncycastle.x509.X509V3CertificateGenerator;
import org.bouncycastle.asn1.x509.*;

/** One short-lived, dedicated trust root; its private key is never persisted. */
@SuppressWarnings("deprecation")
final class LaptopCertificate {
    static final class Material {
        final X509Certificate root,leaf;
        final PrivateKey key;
        Material(X509Certificate root,X509Certificate leaf,PrivateKey key){this.root=root;this.leaf=leaf;this.key=key;}
    }
    static Material generate(String ip) throws Exception {
        if(!ip.matches("[0-9.]+")||InetAddress.getByName(ip).getAddress().length!=4)throw new IllegalArgumentException("IPv4 required");
        KeyPairGenerator gen=KeyPairGenerator.getInstance("RSA");gen.initialize(2048);
        KeyPair ca=gen.generateKeyPair(),server=gen.generateKeyPair();
        SecureRandom random=new SecureRandom();long now=System.currentTimeMillis();
        X500Principal issuer=new X500Principal("CN=mnml Laptop "+UUID.randomUUID());
        X509V3CertificateGenerator root=new X509V3CertificateGenerator();
        setup(root,issuer,issuer,ca.getPublic(),now,random);
        root.addExtension(Extension.basicConstraints,true,new BasicConstraints(0));
        root.addExtension(Extension.keyUsage,true,new KeyUsage(KeyUsage.keyCertSign|KeyUsage.cRLSign));
        X509Certificate caCert=root.generate(ca.getPrivate());
        X509V3CertificateGenerator leaf=new X509V3CertificateGenerator();
        setup(leaf,issuer,new X500Principal("CN="+ip),server.getPublic(),now,random);
        leaf.addExtension(Extension.basicConstraints,true,new BasicConstraints(false));
        leaf.addExtension(Extension.keyUsage,true,new KeyUsage(KeyUsage.digitalSignature|KeyUsage.keyEncipherment));
        leaf.addExtension(Extension.extendedKeyUsage,false,new ExtendedKeyUsage(KeyPurposeId.id_kp_serverAuth));
        leaf.addExtension(Extension.subjectAlternativeName,false,new GeneralNames(new GeneralName(GeneralName.iPAddress,ip)));
        X509Certificate cert=leaf.generate(ca.getPrivate());cert.verify(caCert.getPublicKey());
        return new Material(caCert,cert,server.getPrivate());
    }
    private static void setup(X509V3CertificateGenerator g,X500Principal issuer,X500Principal subject,PublicKey key,long now,SecureRandom random){
        g.setSerialNumber(new BigInteger(128,random).add(BigInteger.ONE));g.setIssuerDN(issuer);g.setSubjectDN(subject);
        g.setNotBefore(new Date(now-300000));g.setNotAfter(new Date(now+30L*86400000));g.setPublicKey(key);g.setSignatureAlgorithm("SHA256withRSA");
    }
    static String pem(String type,byte[] bytes){return "-----BEGIN "+type+"-----\n"+Base64.getMimeEncoder(64,new byte[]{10}).encodeToString(bytes)+"\n-----END "+type+"-----\n";}
    static void save(File directory,Material material,String ip)throws Exception{
        if(!directory.isDirectory()&&!directory.mkdirs())throw new IOException("Certificate storage unavailable");
        Files.write(new File(directory,"server.key").toPath(),pem("PRIVATE KEY",material.key.getEncoded()).getBytes(StandardCharsets.US_ASCII));
        Files.write(new File(directory,"server.pem").toPath(),(pem("CERTIFICATE",material.leaf.getEncoded())+pem("CERTIFICATE",material.root.getEncoded())).getBytes(StandardCharsets.US_ASCII));
        Files.write(new File(directory,"mnml-laptop-ca.cer").toPath(),material.root.getEncoded());
        Files.write(new File(directory,"address").toPath(),ip.getBytes(StandardCharsets.US_ASCII));
    }
    static String fingerprint(byte[] cert)throws Exception{
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(cert);StringBuilder out=new StringBuilder();
        for(byte b:digest){if(out.length()>0)out.append(':');out.append(String.format(Locale.ROOT,"%02X",b&255));}return out.toString();
    }
}
