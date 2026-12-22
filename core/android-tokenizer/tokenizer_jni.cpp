#include <jni.h>
#include <algorithm>
#include <memory>
#include <string>
#include <vector>
#include "sentencepiece_processor.h"

using sentencepiece::SentencePieceProcessor;

extern "C" JNIEXPORT jlong JNICALL
Java_app_dayrhythm_mobile_NativeCore_openTokenizer(JNIEnv* env, jclass, jstring path) {
  try {
    const char* chars = env->GetStringUTFChars(path, nullptr);
    if (!chars) return 0;
    auto release = [&](const char* p) { env->ReleaseStringUTFChars(path, p); };
    const std::unique_ptr<const char, decltype(release)> file(chars, release);
    auto tokenizer = std::make_unique<SentencePieceProcessor>();
    if (!tokenizer->Load(file.get()).ok()) return 0;
    return reinterpret_cast<jlong>(tokenizer.release());
  } catch (...) {
    return 0;
  }
}

extern "C" JNIEXPORT jintArray JNICALL
Java_app_dayrhythm_mobile_NativeCore_tokenize(JNIEnv* env, jclass, jlong handle, jbyteArray utf8) {
  try {
    auto& tokenizer = *reinterpret_cast<SentencePieceProcessor*>(handle);
    std::string text(env->GetArrayLength(utf8), '\0');
    env->GetByteArrayRegion(utf8, 0, text.size(), reinterpret_cast<jbyte*>(text.data()));
    if (env->ExceptionCheck()) return nullptr;

    std::vector<int> pieces;
    if (!tokenizer.Encode(text, &pieces).ok()) return nullptr;
    constexpr size_t token_limit = 510;
    pieces.resize(std::min(pieces.size(), token_limit));
    // SentencePiece trims trailing spaces. XLM-R's exported tokenizer keeps one.
    // Probe the normalized boundary with a suffix that never goes into the embedding.
    if (pieces.size() < token_limit && tokenizer.Normalize(text + "!").ends_with("▁!")) {
      pieces.push_back(tokenizer.PieceToId("▁"));
    }
    std::vector<jint> ids{0};  // XLM-R adds BOS and EOS around the SentencePiece ids.
    for (int piece : pieces) {
      ids.push_back(piece == tokenizer.unk_id() ? 3 : piece + 1);
    }
    ids.push_back(2);
    auto result = env->NewIntArray(ids.size());
    if (result) env->SetIntArrayRegion(result, 0, ids.size(), ids.data());
    return result;
  } catch (...) {
    return nullptr;
  }
}

extern "C" JNIEXPORT void JNICALL
Java_app_dayrhythm_mobile_NativeCore_closeTokenizer(JNIEnv*, jclass, jlong handle) {
  delete reinterpret_cast<SentencePieceProcessor*>(handle);
}
