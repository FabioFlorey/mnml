package local.pea.preview;
public final class LaptopCertificateTest {
    public static void main(String[] args)throws Exception{
        LaptopCertificate.Material m=LaptopCertificate.generate("192.168.10.17");
        m.root.checkValidity();m.leaf.checkValidity();m.leaf.verify(m.root.getPublicKey());
        assert m.root.getBasicConstraints()==0;assert m.leaf.getBasicConstraints()==-1;
        assert m.leaf.getSubjectAlternativeNames().stream().anyMatch(x->x.get(0).equals(7)&&x.get(1).equals("192.168.10.17"));
        assert m.leaf.getExtendedKeyUsage().contains("1.3.6.1.5.5.7.3.1");
        assert LaptopCertificate.fingerprint(m.root.getEncoded()).length()==95;
        assert !java.util.Arrays.equals(m.root.getPublicKey().getEncoded(),m.leaf.getPublicKey().getEncoded());
    }
}
