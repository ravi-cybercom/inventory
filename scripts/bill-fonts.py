# Makes src/assets/bill-*.ttf: Inter with digits of one width and only the letters a bill needs.
# Needs fonttools, and the unpacked npm package @expo-google-fonts/inter in ./package.
from fontTools.ttLib import TTFont
from fontTools import subset
import sys,os
U=list(range(0x20,0x7f))+list(range(0xa0,0x180))+[0x218,0x219,0x21a,0x21b,0x2013,0x2014,0x2018,0x2019,0x201a,0x201c,0x201d,0x201e,0x2020,0x2022,0x2026,0x2030,0x2039,0x203a,0x20a8,0x20a9,0x20ab,0x20ac,0x20b1,0x20b9,0x20ba,0x20bd,0x2122,0x2212,0xd7,0x202f,0x2009]
for src,out in (('400Regular/Inter_400Regular','bill-regular'),('600SemiBold/Inter_600SemiBold','bill-bold')):
    f=TTFont(f'package/{src}.ttf')
    names=set(f.getGlyphOrder())
    for t in f['cmap'].tables:
        if t.isUnicode():
            for d,n in zip('0123456789',['zero','one','two','three','four','five','six','seven','eight','nine']):
                if n+'.tf' in names: t.cmap[ord(d)]=n+'.tf'
                elif n+'.tnum' in names: t.cmap[ord(d)]=n+'.tnum'
    o=subset.Options(); o.layout_features=[]; o.hinting=False; o.drop_tables+=['GPOS','GSUB','GDEF','STAT']; o.name_IDs=[0,1,2,3,4,5,6,13,14]; o.glyph_names=False
    s=subset.Subsetter(o); s.populate(unicodes=U); s.subset(f); f.save(out+'.ttf')
    m=f.getBestCmap(); print(out,os.path.getsize(out+'.ttf'),[hex(u) for u in U if u not in m],{f['hmtx'][m[ord(c)]][0] for c in '0123456789'})
