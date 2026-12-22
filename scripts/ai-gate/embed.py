"""CI only: run the pinned INT8 e5 file on seeds (passage and query) and holdout (query) for the accuracy gate."""
import json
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


vectors = {}
for prefix, path in (
    ("passage: ", "src/ai/seed/egyptianSeeds.json"),
    ("query: ", "src/ai/seed/egyptianSeeds.json"),  # leave-one-out threshold choice
    ("query: ", "src/ai/seed/egyptianHoldout.json"),
):
    for row in rows(path):
        vectors[prefix + row["text"]] = embed(prefix + row["text"])
with open(out_path, "w", encoding="utf-8") as out:
    json.dump(vectors, out)
