"""Synthetic Bayer DNG fixture, containing actual sensor samples and no JPEG preview."""
import io
import shutil
import struct
import unittest
from apps.media import backend


def dng_fixture():
    w, h = 256, 192
    tags = []
    def tag(n, t, vals):
        if t == 2:
            raw = vals.encode()+b"\0"
            count = len(raw)
        elif t == 1:
            raw = bytes(vals)
            count = len(vals)
        elif t in (3, 4):
            raw = struct.pack("<"+("H" if t==3 else "I")*len(vals), *vals)
            count = len(vals)
        else:
            raw = b"".join(struct.pack("<"+("II" if t==5 else "ii"), *v) for v in vals)
            count = len(vals)
        tags.append((n,t,count,raw))
    for n,t,v in [
        (256,4,[w]),(257,4,[h]),(258,3,[16]),(259,3,[1]),(262,3,[32803]),
        (271,2,"Synthetic"),(272,2,"Test Bayer"),(273,4,[0]),(274,3,[1]),
        (277,3,[1]),(278,4,[h]),(279,4,[w*h*2]),(284,3,[1]),
        (33421,3,[2,2]),(33422,1,[0,1,1,2]),(50706,1,[1,4,0,0]),
        (50707,1,[1,1,0,0]),(50708,2,"Synthetic Test Bayer"),
        (50710,1,[0,1,2]),(50711,3,[1]),(50714,3,[0]),(50717,4,[4095]),
        (50721,10,[(1,1),(0,1),(0,1),(0,1),(1,1),(0,1),(0,1),(0,1),(1,1)]),
        (50728,5,[(1,1),(1,1),(1,1)]),(50778,3,[21])
    ]:
        tag(n,t,v)
    tags.sort()
    offset = 8+2+12*len(tags)+4
    extra, entries = bytearray(), []
    for n,t,count,raw in tags:
        if n==273:
            entries.append((n,t,count,None))
            continue
        if len(raw)<=4:
            val=raw.ljust(4,b"\0")
        else:
            val=struct.pack("<I",offset+len(extra))
            extra.extend(raw)
            if len(extra)%2:
                extra.append(0)
        entries.append((n,t,count,val))
    data=struct.pack("<"+"H"*(w*h),*(min(4095,500+x*6+y*4+(x%2)*500+(y%2)*300) for y in range(h) for x in range(w)))
    result=io.BytesIO()
    result.write(b"II*\0"+struct.pack("<I",8)+struct.pack("<H",len(tags)))
    for n,t,count,val in entries:
        result.write(struct.pack("<HHI",n,t,count)+(val if val is not None else struct.pack("<I",offset+len(extra))))
    result.write(b"\0"*4+extra+data)
    return result.getvalue()


@unittest.skipUnless(shutil.which("magick") and shutil.which("raw-identify"),"RAW decoder unavailable")
class RawPhotos(unittest.TestCase):
    def test_develop_raw(self):
        raw=dng_fixture()
        png,mime=backend.edit(io.BytesIO(raw),len(raw),"kind=image&op=raw")
        self.assertEqual(mime,"image/png")
        self.assertEqual(png[:8],b"\x89PNG\r\n\x1a\n")
        self.assertEqual(struct.unpack(">II",png[16:24]),(256,192))
        self.assertEqual(png[24:26],bytes([8,2]))

    def test_reject_invalid_and_oversize_raw(self):
        for raw,length in [(b"not raw",7),(b"",0),(b"",backend.LIMIT+1)]:
            with self.assertRaises(ValueError):
                backend.edit(io.BytesIO(raw),length,"kind=image&op=raw")
