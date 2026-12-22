"""CI only: Hugging Face ids for the golden strings, one "ids<TAB>text" line each."""
import json
import sys

from transformers import AutoTokenizer

tokenizer = AutoTokenizer.from_pretrained("Xenova/multilingual-e5-small", revision="761b726d")
with open("core/tests/tokenizer_golden.json", encoding="utf-8") as golden:
    strings = json.load(golden)["strings"]
with open(sys.argv[1], "w", encoding="utf-8", newline="\n") as out:
    for text in strings:
        out.write(" ".join(map(str, tokenizer(text)["input_ids"])) + "\t" + text + "\n")
