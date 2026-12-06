#!/usr/bin/env python3
"""Subset the OpenMono family for the site and write woff2 subsets.

Sources are the system-installed upstream OpenMono TTFs:
  /Library/Fonts/OpenMono[Kinky|NerdPlus][-<Width>][<Style>].ttf
  Plain:   OpenMono-Regular.ttf            OpenMono-Condensed.ttf
  Kinky:   OpenMonoKinky-Regular.ttf       OpenMonoKinky-Condensed.ttf
  Nerd:    OpenMonoNerdPlus-Regular.ttf    OpenMonoNerdPlus-Condensed.ttf
  (Nerd sources are the Nerd Plus build = OpenMono Nerd + Nerd Fonts patcher,
   same as the existing UltraCondensed subsets.)

Writes the Regular and Condensed subsets (all four styles) into
  web/public/fonts/openmono[-kinky|-nerd]/. UltraCondensed subsets are
already shipped; add ('UltraCondensed', 'UltraCondensed') to WIDTHS to
regenerate them too. Output names: <Prefix>-<Width><Style>.woff2 where
Regular uses 'Regular' as the style slot (e.g. OpenMono-Regular.woff2,
OpenMono-CondensedItalic.woff2).

Recipe (matches the shipped UltraCondensed subsets):
  unicodes: 0020-007E 00A0-024F 1E00-1EFF 2010-2027 2030-205E 20AC
            2190-22FF 2500-25FF FB01-FB02 (+ Nerd icon PUA list for Nerd)
  layout:   calt ccmp locl mark mkmk liga kern dlig rclt rlig zero
            NWID WWID frac numr dnom lnum onum cv01-cv04 (kept when present)
"""
import os
import subprocess
import sys
from fontTools.ttLib import TTFont

UNICODES = (
    '0020-007E,00A0-024F,1E00-1EFF,2010-2027,2030-205E,20AC,'
    '2190-22FF,2500-25FF,FB01-FB02'
)
ICON_PUA = (
    'E226,E22B,E28E,E303,E348,E60D,E621,E628,E62B,E65B,E6B2,E709,E725,E727,E736,E749,E76F,E820,'
    'EA6D,EA84,EAA5,EB01,EB06,EB2A,EB51,EB6E,EB71-EB72,EB86,ED03,ED05,EE1B,EE6B,EE77,EF7C,EF85,'
    'EFA8,EFBB,EFC9,EFCC,F001-F002,F004-F005,F007,F00C-F00D,F015,F017,F019,F024,F02D,F031,F03A,'
    'F03E,F042,F044,F04C,F053-F054,F067-F068,F06A,F06E,F071,F074,F078,F07B,F080,F08E,F091-F092,'
    'F094,F099,F09B,F09E,F0AC,F0B1,F0C0,F0C5,F0C7,F0C9,F0E0,F0E7,F0E9,F0EB,F111,F11C,F120-F121,'
    'F135,F15B,F16C,F19C-F19D,F1B8,F1BC,F1D8,F1DA,F1EA,F1FC,F201-F202,F233,F238,F2B5,F2BD,'
    'F2C1-F2C2,F36F,F407,F413,F43A,F467,F46D,F471,F489-F48A,F4B5,F4D3,F522,'
    'F0219,F0224,F0256,F0328,F03D8,F0428,F0431,F046E,F0857,F09D9,F09DB,F0A66,F0BCA,F0DCF,F0E0C,F0E87,F1028,F1673,F1803,F1821'
)
LAYOUT = 'calt,ccmp,locl,mark,mkmk,liga,kern,dlig,rclt,rlig,zero,NWID,WWID,frac,numr,dnom,lnum,onum,cv01,cv02,cv03,cv04'

# (upstream family prefix, output dir, output family prefix, is_nerd)
JOBS = [
    ('OpenMono', 'web/public/fonts/openmono', 'OpenMono', False),
    ('OpenMonoKinky', 'web/public/fonts/openmono-kinky', 'OpenMonoKinky', False),
    ('OpenMonoNerdPlus', 'web/public/fonts/openmono-nerd', 'OpenMonoNerd', True),
]
# (width infix in source filename, width infix in output filename)
WIDTHS = [('', ''), ('Condensed', 'Condensed')]
STYLES = [('', 'Regular'), ('Italic', 'Italic'), ('Bold', 'Bold'), ('BoldItalic', 'BoldItalic')]

def expand(unicodes: str):
    out = []
    for tok in unicodes.split(','):
        if '-' in tok:
            a, b = tok.split('-')
            out.extend(range(int(a, 16), int(b, 16) + 1))
        else:
            out.append(int(tok, 16))
    return out

def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    redo_all = '--all' in sys.argv
    jobs = list(JOBS)
    for src_family, outdir, out_prefix, is_nerd in jobs:
        for w_src, w_out in WIDTHS:
            for s_src, style_name in STYLES:
                if w_src == '':
                    base = f'{src_family}-{s_src or "Regular"}.ttf'
                elif s_src == '':
                    base = f'{src_family}-{w_src}.ttf'
                else:
                    base = f'{src_family}-{w_src}{s_src}.ttf'
                src = os.path.join('/Library/Fonts', base)
                out_name = f'{out_prefix}-{w_out}{style_name}.woff2'
                out = os.path.join(root, outdir, out_name)
                if not os.path.exists(src):
                    print('MISSING SOURCE', src)
                    sys.exit(1)
                unicodes = UNICODES + (',' + ICON_PUA if is_nerd else '')
                cmd = ['pyftsubset', src,
                       '--flavor=woff2',
                       '--unicodes=' + unicodes,
                       '--layout-features=' + LAYOUT,
                       '--no-hinting', '--desubroutinize',
                       '--output-file=' + out]
                print('subset', base, '->', out_name)
                subprocess.run(cmd, check=True, capture_output=True)
                f = TTFont(out)
                cmap = f.getBestCmap()
                need = expand(unicodes)
                missing = [c for c in need if c not in cmap]
                feats = sorted({r.FeatureTag for r in f['GSUB'].table.FeatureList.FeatureRecord}) if 'GSUB' in f else []
                if missing:
                    print('    MISSING', len(missing), ['U+%04X' % c for c in missing[:8]])
                    sys.exit(1)
                print('    OK glyphs=%d codepoints=%d features=%s' % (f['maxp'].numGlyphs, len(cmap), ','.join(feats)))

if __name__ == '__main__':
    main()
