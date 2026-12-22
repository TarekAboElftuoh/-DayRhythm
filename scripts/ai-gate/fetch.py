"""CI only: download one pinned model file and refuse it unless the hash in core/ai-packs.json matches."""
import hashlib
import json
import sys
import urllib.request

pack_id, name, target = sys.argv[1:4]
with open("core/ai-packs.json", encoding="utf-8") as manifest:
    pack = next(p for p in json.load(manifest)["packs"] if p["packId"] == pack_id)
file = next(f for f in pack["files"] if f["name"] == name)
urllib.request.urlretrieve(file["url"], target)
digest = hashlib.sha256()
with open(target, "rb") as data:
    for block in iter(lambda: data.read(1 << 20), b""):
        digest.update(block)
if digest.hexdigest() != file["sha256"]:
    sys.exit(f"{name}: sha256 {digest.hexdigest()} does not match the manifest")
