#pragma once
#include <cstddef>
#include <cstdint>

#include "dayrhythm/core.h"

// XLM-R (multilingual-e5) tokenizer: SentencePiece pieces with the fairseq id layout,
// <s>=0, <pad>=1, </s>=2, <unk>=3, every other SentencePiece id shifted by +1.
#define DR_TOKENIZER_MAX_TOKENS 512

inline int32_t dr_fairseq_id(int32_t sentencepiece_id) {
  return sentencepiece_id == 0 ? 3 : sentencepiece_id + 1;
}

#ifdef __cplusplus
extern "C" {
#endif

typedef struct dr_tokenizer dr_tokenizer_t;

// Loads sentencepiece.bpe.model from a UTF-8 path. Returns null on any failure.
DR_API dr_tokenizer_t* dr_tokenizer_load(const char* utf8_path);

// Writes <s> ids </s> into out_ids, cut to min(max_tokens, 512) with </s> kept. 0 on success.
DR_API int dr_tokenizer_encode(const dr_tokenizer_t* tokenizer, const char* utf8_text, int max_tokens,
                               int32_t* out_ids, int* out_len);

DR_API void dr_tokenizer_free(dr_tokenizer_t* tokenizer);

#ifdef __cplusplus
}
#endif
