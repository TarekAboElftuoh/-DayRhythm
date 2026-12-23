"""CI only: run the pinned INT8 e5 file on seeds (raw and normalized, passage and query) and holdout (query)."""
import json
import subprocess
import sys

import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer

model_path, out_path = sys.argv[1:3]
tokenizer = AutoTokenizer.from_pretrained("Xenova/multilingual-e5-small", revision="761b726d")
session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
names = {i.name for i in session.get_inputs()}


def embed(text):
    encoded = tokenizer(text, truncation=True, max_length=512, return_tensors="np")
    feed = {k: v.astype(np.int64) for k, v in encoded.items() if k in names}
    if "token_type_ids" in names:
        feed["token_type_ids"] = np.zeros_like(feed["input_ids"])
    hidden = session.run(None, feed)[0]
    mask = encoded["attention_mask"][..., None]
    vector = (hidden * mask).sum(axis=1)[0] / mask.sum()
    return [round(float(x), 7) for x in vector / np.linalg.norm(vector)]


def rows(path):
    with open(path, encoding="utf-8") as data:
        return json.load(data)


# The app's own normalizer (Node strips the types), so Python never re-implements it.
NORMALIZE = """
const { normalizeEgyptian } = await import('./src/ai/egyptian/normalize.ts');
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
process.stdout.write(JSON.stringify(JSON.parse(Buffer.concat(chunks).toString('utf8')).map(normalizeEgyptian)));
"""


def normalize(texts):
    done = subprocess.run(
        ["node", "--input-type=module", "-e", NORMALIZE],
        input=json.dumps(texts), capture_output=True, encoding="utf-8", check=True,
    )
    return json.loads(done.stdout)


seed_paths = (
    "src/ai/seed/egyptianSeeds.json",
    "src/ai/seed/egyptianSeedsMore.json",
    "src/ai/seed/tierZeroSeeds.json",
)
seeds = [row for path in seed_paths for row in rows(path)]
raw_texts = [row["text"] for row in seeds]
texts = dict.fromkeys(raw_texts + normalize(raw_texts))  # Unique, in order.
vectors = {}
for prefix in ("passage: ", "query: "):  # Seed queries support leave-group-out.
    for text in texts:
        vectors[prefix + text] = embed(prefix + text)
for row in rows("src/ai/seed/egyptianHoldout.json"):
    vectors["query: " + row["text"]] = embed("query: " + row["text"])
with open(out_path, "w", encoding="utf-8") as out:
    json.dump(vectors, out)
