from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET
import json

root = Path(__file__).resolve().parents[1]
p = json.loads((root / "package.json").read_text(encoding="utf-8"))
manifest = ET.Element("PackageManifest", Version="2.0.0", xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011")
meta = ET.SubElement(manifest, "Metadata")
ET.SubElement(meta, "Identity", Language="en-US", Id=p["name"], Version=p["version"], Publisher=p["publisher"])
for key in ["DisplayName", "Description", "Categories"]:
    ET.SubElement(meta, key).text = {"DisplayName":p["displayName"], "Description":p["description"], "Categories":"Linters"}[key]
ET.SubElement(meta, "Icon").text = "extension/" + p["icon"]
props = ET.SubElement(meta, "Properties")
ET.SubElement(props, "Property", Id="Microsoft.VisualStudio.Code.Engine", Value=p["engines"]["vscode"])
installation = ET.SubElement(manifest, "Installation")
ET.SubElement(installation, "InstallationTarget", Id="Microsoft.VisualStudio.Code")
ET.SubElement(manifest, "Dependencies")
assets = ET.SubElement(manifest, "Assets")
for key, name in [("Microsoft.VisualStudio.Code.Manifest", "package.json"), ("Microsoft.VisualStudio.Services.Content.Details", "README.md"), ("Microsoft.VisualStudio.Services.Icons.Default", p["icon"])]:
    ET.SubElement(assets, "Asset", Type=key, Path="extension/" + name, Addressable="true")
types = ET.Element("Types", xmlns="http://schemas.openxmlformats.org/package/2006/content-types")
for ext, mime in [("json","application/json"), ("js","application/javascript"), ("md","text/markdown"), ("vsixmanifest","text/xml"), ("png","image/png"), ("mjs","application/javascript")]:
    ET.SubElement(types, "Default", Extension=ext, ContentType=mime)
with ZipFile(root / (p["name"] + "-" + p["version"] + ".vsix"), "w", ZIP_DEFLATED) as z:
    z.writestr("extension.vsixmanifest", ET.tostring(manifest, encoding="utf-8", xml_declaration=True))
    z.writestr("[Content_Types].xml", ET.tostring(types, encoding="utf-8", xml_declaration=True))
    files = [root / "package.json", root / "README.md", root / p["icon"]]
    for directory, pattern in [("src", "*.js"), ("docs/screenshots", "*.png"), ("examples", "*.mjs")]:
        files.extend(sorted((root / directory).glob(pattern)))
    for file in files:
        z.write(file,"extension/"+file.relative_to(root).as_posix())
