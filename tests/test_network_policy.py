"""Cross-language boundary parity without a network or DNS lookup."""
import ipaddress
import pathlib
import shutil
import subprocess
import tempfile
import unittest
from shared import network_policy as policy
from shared.public_http import checked_url

class PublicNetworkPolicy(unittest.TestCase):
    def cases(self):
        cases = {
            "8.8.8.8": True, "1.1.1.1": True, "192.0.0.9": False,
            "100.63.255.255": True, "100.64.0.0": False,
            "100.127.255.255": False, "100.128.0.0": True,
            "172.15.255.255": True, "172.16.0.0": False,
            "172.31.255.255": False, "172.32.0.0": True,
            "2001:4860:4860::8888": True, "2606:4700:4700::1111": True,
            "::": False, "::1": False, "64:ff9b::a00:1": False,
            "::ffff:8.8.8.8": True, "::ffff:192.168.1.1": False,
            "2001:db8::1": False, "2002:0808:0808::1": False,
            "2001:2::1": False, "3fff::1": False, "fc00::1": False,
            "fe80::1": False, "ff02::1": False,
        }
        for net in policy.V4+policy.V6:
            cases[str(net.network_address)]=False
            cases[str(net.broadcast_address)]=False
        return cases

    def test_address_and_hostname(self):
        for addr,expected in self.cases().items():
            with self.subTest(addr=addr):self.assertEqual(policy.public_address(addr),expected)
        for host in ("localhost","LOCALHOST.","host.local","host.internal","home.arpa","foo.home.arpa."):
            self.assertFalse(policy.public_host(host))
            with self.assertRaises(ValueError):checked_url("https://"+host+"/")
        self.assertTrue(policy.public_host("example.org."))
        for url in ("http://example.org:443/","https://example.org:80/","https://user:pass@example.org/","https://example.org/#x"):
            with self.assertRaises(ValueError):checked_url(url)
        self.assertEqual(checked_url("https://example.org:443/").port,443)
        self.assertFalse(policy.public_address("fe80::1%wlan0"))

    @unittest.skipUnless(shutil.which("javac") and shutil.which("java"),"JDK required")
    def test_generated_java_parity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=pathlib.Path(tmp)
            (root/"NetworkPolicy.java").write_text(policy.java_source())
            body=[]
            for addr,expected in self.cases().items():
                raw=",".join("(byte)"+str(n) for n in ipaddress.ip_address(addr).packed)
                body.append("check(NetworkPolicy.publicAddress(new byte[]{"+raw+"})=="+str(expected).lower()+',"'+addr+'");')
            for name in ("localhost","LOCALHOST.","test.local","test.internal","home.arpa","foo.home.arpa.","example.org."):
                body.append('check(NetworkPolicy.publicHost("'+name+'")=='+str(policy.public_host(name)).lower()+',"'+name+'");')
            (root/"PolicyTest.java").write_text('package local.pea.preview; public class PolicyTest { static void check(boolean ok,String name){if(!ok)throw new AssertionError(name);} public static void main(String[] args){'+"".join(body)+'}}')
            subprocess.run(["javac","-d",tmp,str(root/"NetworkPolicy.java"),str(root/"PolicyTest.java")],check=True)
            subprocess.run(["java","-cp",tmp,"local.pea.preview.PolicyTest"],check=True)
