// Without arguments: id mapping and error paths (CTest).
// With <sentencepiece.bpe.model> <expected.tsv>: ids must equal Hugging Face's.
// Each expected line is "id id id<TAB>text".
#include "dayrhythm/tokenizer.h"

#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

// assert() is compiled out in Release, which is what CI builds.
#define CHECK(condition)                                              \
  do {                                                                \
    if (!(condition)) {                                               \
      std::fprintf(stderr, "FAILED line %d: %s\n", __LINE__, #condition); \
      return 1;                                                       \
    }                                                                 \
  } while (0)

int main(int argc, char** argv) {
  CHECK(dr_fairseq_id(0) == 3);
  CHECK(dr_fairseq_id(3) == 4);
  CHECK(dr_tokenizer_load(nullptr) == nullptr);
  CHECK(dr_tokenizer_load("missing.model") == nullptr);
  int32_t ids[DR_TOKENIZER_MAX_TOKENS];
  int count = 0;
  CHECK(dr_tokenizer_encode(nullptr, "x", 8, ids, &count) != 0);
  if (argc < 3) return 0;

  dr_tokenizer_t* tokenizer = dr_tokenizer_load(argv[1]);
  CHECK(tokenizer != nullptr);
  std::ifstream expected(argv[2], std::ios::binary);
  std::string line;
  int rows = 0, failed = 0;
  while (std::getline(expected, line)) {
    const size_t tab = line.find('\t');
    if (tab == std::string::npos) continue;
    std::istringstream numbers(line.substr(0, tab));
    std::vector<int32_t> want;
    for (int32_t id; numbers >> id;) want.push_back(id);
    const std::string text = line.substr(tab + 1);
    CHECK(dr_tokenizer_encode(tokenizer, text.c_str(), DR_TOKENIZER_MAX_TOKENS, ids, &count) == 0);
    ++rows;
    if (std::vector<int32_t>(ids, ids + count) != want) {
      ++failed;
      std::fprintf(stderr, "row %d differs: %s\n", rows, text.c_str());
    }
  }

  std::string longText;
  for (int i = 0; i < 2000; ++i) longText += "word ";
  CHECK(dr_tokenizer_encode(tokenizer, longText.c_str(), DR_TOKENIZER_MAX_TOKENS, ids, &count) == 0);
  CHECK(count == DR_TOKENIZER_MAX_TOKENS && ids[0] == 0 && ids[count - 1] == 2);
  dr_tokenizer_free(tokenizer);
  std::printf("tokenizer: %d/%d rows equal\n", rows - failed, rows);
  return rows >= 20 && failed == 0 ? 0 : 1;
}
