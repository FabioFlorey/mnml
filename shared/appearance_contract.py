"""Canonical built-in palettes and generated first-paint assets.

Run python3 -m shared.appearance_contract after changing a palette or route.
The Android build and host tests reject stale generated regions.
"""
from pathlib import Path
import json
from . import routes

PALETTES={
    "light":{"bg":"f5f5f5","fg":"2d2224","border":"dddddd","muted":"666666","accent":"0a67c3"},
    "dark":{"bg":"111111","fg":"f5f5f5","border":"2a2a2a","muted":"999999","accent":"ff5ca8"},
    "monochrome":{"bg":"000000","fg":"ffffff","border":"444444","muted":"aaaaaa","accent":"ffffff"},
}
SELECTORS={"light":":root","dark":"[data-theme=dark]","monochrome":"[data-theme=monochrome]"}

# CSS px and Android dp are the same logical layout unit at default scale.
HEADER = {
    "target": 44,
    "icon": 17,
    "edge": 10.4,
    "vertical": 0.8,
    "gap": 2,
    "line": 1,
    "gutter": 16,
    "compact_gutter": 6,
    "compact_width": 350,
    "max_content": 768,
    "main_top": 8,
    "section_top": 0,
    "heading_min": 13.6,
    "heading_max": 20,
    "heading_ratio": 0.038,
}

def layout_css_source():
    """Generate canonical CSS layout custom properties from the shared Android/browser dimensions."""
    scalable = {"edge", "vertical", "gutter", "compact_gutter", "max_content",
                "main_top", "heading_min", "heading_max"}
    def dimension(key, value):
        """Format a layout dimension as rem or px according to its font-scaling contract."""
        return f"{value / 16:g}rem" if key in scalable else f"{value:g}px"
    return ":root{" + ";".join(
        "--layout-" + key.replace("_", "-") + ":" + dimension(key, value)
        for key, value in HEADER.items() if key != "heading_ratio"
    ) + f";--layout-heading-fluid:{HEADER['heading_ratio'] * 100:g}vw}}"


def layout_java_source():
    """Generate the Android layout constants from HEADER without duplicating their values."""
    return ("package local.pea.preview;\nfinal class LayoutContract {\n"
            + "".join("    static final float " + key.upper() + "=" + str(value) + "f;\n"
                      for key, value in HEADER.items()) + "}\n")


def css_source():
    # Keep the established CSS custom-property spelling for consumers that
    # read these values as strings, not just as computed colors.
    """Generate CSS palette selectors and custom properties from the canonical built-in palettes."""
    def hex_value(v):
        """Use short CSS hexadecimal spelling only when every pair of digits matches."""
        return v[::2] if all(v[i]==v[i+1] for i in (0,2,4)) else v
    return "\n".join(SELECTORS[name]+"{"+";".join("--site-"+k+":#"+hex_value(v) for k,v in row.items())+";color-scheme:"+("light" if name=="light" else "dark")+"}" for name,row in PALETTES.items())

def js_source():
    """Generate the browser app catalog and appearance defaults as compact JSON declarations."""
    apps=["launcher","settings"]+[row[0].strip("/") for row in routes.LAUNCHER]
    defaults={name:{"background":"#"+row["bg"],"accent":"#"+row["accent"]} for name,row in PALETTES.items()}
    compact=lambda v:json.dumps(v,separators=(",",":"))
    return " const apps="+compact(apps)+";\n const defaults="+compact(defaults)+";"

def app_names_source():
    """Generate the localized app-name dictionary consumed by shared/i18n.js."""
    return " const appNames="+json.dumps(routes.APP_NAMES,ensure_ascii=False,separators=(",",":"))+";"

def java_source():
    """Generate Android ARGB theme constants from the canonical palettes."""
    return ("package local.pea.preview;\nfinal class ThemeContract {\n"
            +"".join("    static final int "+name.upper()+"_"+key.upper()+"=0xff"+value+";\n"
                      for name,row in PALETTES.items() for key,value in row.items())+"}\n")

def generated_region(path,start,end,expected,write=False):
    """Check or replace exactly one generated region in a source file.

    Args:
        path: Source file containing the region.
        start: Unique opening marker, including its boundary whitespace.
        end: Unique closing marker.
        expected: Canonical region contents.
        write: Repair the region when true; otherwise validate only.

    Raises:
        ValueError: If markers are missing/repeated or a checked region is stale.

    Side effects:
        Writes only the marked region when repair is requested.
    """
    source=path.read_text()
    if source.count(start)!=1 or source.count(end)!=1:raise ValueError("Missing or repeated generated region: "+str(path))
    prefix,rest=source.split(start,1);actual,suffix=rest.split(end,1)
    if actual!=expected:
        if not write:raise ValueError("Stale generated theme assets: "+str(path))
        path.write_text(prefix+start+expected+end+suffix)

def check(root,write=False):
    """Validate or regenerate the browser palette, layout, app-name and theme-data regions."""
    generated_region(root/"shared/i18n.js"," // BEGIN GENERATED APP NAMES\n","\n // END GENERATED APP NAMES",app_names_source(),write)
    generated_region(root/"shared/base.css","/* BEGIN GENERATED PALETTES */\n","\n/* END GENERATED PALETTES */",css_source(),write)
    generated_region(root/"shared/base.css","/* BEGIN GENERATED LAYOUT */\n","\n/* END GENERATED LAYOUT */",layout_css_source(),write)
    generated_region(root/"shared/theme.js"," // BEGIN GENERATED THEME DATA\n","\n // END GENERATED THEME DATA",js_source(),write)

if __name__=="__main__":
    check(Path(__file__).resolve().parents[1],write=True)
