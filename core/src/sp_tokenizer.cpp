#include "dayrhythm/tokenizer.h"

#include <sentencepiece_processor.h>

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <memory>
#include <string>
#include <vector>

struct dr_tokenizer {
  sentencepiece::SentencePieceProcessor processor;
};

namespace {
// Hugging Face splits XLM-R input on whitespace first, so runs collapse and the ends are trimmed.
std::string collapseSpaces(const char* text) {
  std::string out;
  bool gap = false;
  for (; *text; ++text) {
    if (*text == ' ' || (*text >= '\t' && *text <= '\r')) {
      gap = !out.empty();
      continue;
    }
    if (gap) out += ' ';
    gap = false;
    out += *text;
  }
  return out;
}
}  // namespace

// No exception may cross the C ABI.
dr_tokenizer_t* dr_tokenizer_load(const char* utf8_path) {
  if (!utf8_path) return nullptr;
  try {
    // Read the bytes ourselves: a Windows user folder may hold non-ASCII characters.
    const std::filesystem::path path(std::u8string(reinterpret_cast<const char8_t*>(utf8_path)));
    std::ifstream file(path, std::ios::binary);
    if (!file) return nullptr;
    const std::string model((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    auto tokenizer = std::make_unique<dr_tokenizer>();
    if (model.empty() || !tokenizer->processor.LoadFromSerializedProto(model).ok()) return nullptr;
    return tokenizer.release();
  } catch (...) {
    return nullptr;
  }
}

int dr_tokenizer_encode(const dr_tokenizer_t* tokenizer, const char* utf8_text, int max_tokens,
                        int32_t* out_ids, int* out_len) {
  if (!tokenizer || !utf8_text || !out_ids || !out_len || max_tokens < 2) return -1;
  try {
    std::vector<int> pieces;
    if (!tokenizer->processor.Encode(collapseSpaces(utf8_text), &pieces).ok()) return -2;
    const size_t limit = static_cast<size_t>(std::min(max_tokens, DR_TOKENIZER_MAX_TOKENS));
    const size_t count = std::min(pieces.size(), limit - 2);
    out_ids[0] = 0;
    for (size_t i = 0; i < count; ++i) out_ids[i + 1] = dr_fairseq_id(pieces[i]);
    out_ids[count + 1] = 2;
    *out_len = static_cast<int>(count + 2);
    return 0;
  } catch (...) {
    return -2;
  }
}

void dr_tokenizer_free(dr_tokenizer_t* tokenizer) { delete tokenizer; }
