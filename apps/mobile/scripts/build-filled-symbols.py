"""Builds assets/fonts/MaterialSymbolsFilled.ttf, the glyphs Android draws for `.fill` names (H55).

The static fonts `expo-symbols` ships have no filled style, so this freezes FILL=1 of the variable
Material Symbols font (Apache 2.0) and keeps only the glyphs the `.fill` names use.

    pip install fonttools
    curl -L -o /path/to/variable.ttf 'https://github.com/google/material-design-icons/raw/master/variablefont/MaterialSymbolsOutlined%5BFILL%2CGRAD%2Copsz%2Cwght%5D.ttf'
    python scripts/build-filled-symbols.py /path/to/variable.ttf
"""

import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

app = Path(__file__).resolve().parent.parent
codepoints = json.loads((app / "node_modules/expo-symbols/src/android/symbols.json").read_text())
names = re.findall(
    r'^\s+"?([a-z0-9._]+)"?: "([a-z0-9_]+)",',
    (app / "lib/symbol-names.ts").read_text(),
    re.MULTILINE,
)
filled = {codepoints[android] for name, android in names if re.search(r"\.fill(\.|$)", name)}

# opsz 24 and wght 400 are what the static regular font draws.
font = instancer.instantiateVariableFont(
    TTFont(sys.argv[1], recalcTimestamp=False), {"FILL": 1, "GRAD": 0, "opsz": 24, "wght": 400}
)
options = subset.Options(layout_features=[], name_IDs=["*"])
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=filled)
subsetter.subset(font)
font.save(app / "assets/fonts/MaterialSymbolsFilled.ttf")
print(f"{len(filled)} filled glyphs")
