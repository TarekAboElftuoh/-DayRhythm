#include <jni.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <memory>
#include <mutex>
#include <new>
#include <string>
#include <vector>

#include "json-schema-to-grammar.h"
#include "llama.h"

namespace {
using Cancellation = std::atomic_bool;
using Clock = std::chrono::steady_clock;
enum Result { error = -1, stop = 0, length = 1, aborted = 2, context_full = 3 };
constexpr int batch_size = 128;

bool is_cancelled(void* flag) {
  return static_cast<Cancellation*>(flag)->load(std::memory_order_relaxed);
}

std::string read_bytes(JNIEnv* env, jbyteArray bytes) {
  std::string result(env->GetArrayLength(bytes), '\0');
  env->GetByteArrayRegion(bytes, 0, result.size(), reinterpret_cast<jbyte*>(result.data()));
  return result;
}

// A tokenizer piece may end in the middle of a UTF-8 character.
size_t complete_utf8_prefix(const std::string& pending) {
  if (pending.empty()) return 0;
  size_t start = pending.size() - 1;
  while (start > 0 && (static_cast<unsigned char>(pending[start]) & 0xc0) == 0x80) --start;
  const auto lead = static_cast<unsigned char>(pending[start]);
  const size_t width = lead < 0x80 ? 1 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
  return pending.size() - start >= width ? pending.size() : start;
}

class Stream {
 public:
  Stream(JNIEnv* env, jobject callback) : env_(env), callback_(callback) {
    jclass type = env->GetObjectClass(callback);
    bytes_ = env->GetMethodID(type, "onBytes", "([BZ)V");
    if (bytes_) threads_ = env->GetMethodID(type, "threads", "()I");
    env->DeleteLocalRef(type);
  }

  bool ready() const { return bytes_ && threads_; }
  int threads() { return env_->CallIntMethod(callback_, threads_); }

  bool append(const llama_vocab* vocab, llama_token token) {
    char local[256];
    int size = llama_token_to_piece(vocab, token, local, sizeof(local), 0, false);
    if (size >= 0) {
      pending_.append(local, size);
    } else {
      std::string piece(-size, '\0');
      size = llama_token_to_piece(vocab, token, piece.data(), piece.size(), 0, false);
      if (size < 0) return false;
      pending_.append(piece.data(), size);
    }
    if (Clock::now() - flushed_ < std::chrono::milliseconds(50)) return true;
    return flush(false);
  }

  bool flush(bool last) {
    const size_t count = complete_utf8_prefix(pending_);
    if (last && count != pending_.size()) return false;
    if (!count) return true;
    jbyteArray bytes = env_->NewByteArray(count);
    if (!bytes) return false;
    env_->SetByteArrayRegion(bytes, 0, count, reinterpret_cast<const jbyte*>(pending_.data()));
    if (!env_->ExceptionCheck()) env_->CallVoidMethod(callback_, bytes_, bytes, jboolean(last));
    env_->DeleteLocalRef(bytes);
    if (env_->ExceptionCheck()) return false;
    pending_.erase(0, count);
    flushed_ = Clock::now();
    return true;
  }

 private:
  JNIEnv* env_;
  jobject callback_;
  jmethodID bytes_ = nullptr;
  jmethodID threads_ = nullptr;
  std::string pending_;
  Clock::time_point flushed_ = Clock::now();
};

int generate(JNIEnv* env, llama_model* model, Cancellation* cancel, const std::string& chat,
             const std::string& options, int context_size, int max_tokens, Stream& stream) {
  if (is_cancelled(cancel)) return aborted;
  if (context_size < 256 || context_size > 8192 || max_tokens >= context_size) return context_full;
  // Qwen3.5 enable_thinking=false. Decode the closed prefix only as context, never as grammar input.
  const std::string prompt = chat + "<think>\n\n</think>\n\n";
  auto* vocab = llama_model_get_vocab(model);
  int n = llama_tokenize(vocab, prompt.data(), prompt.size(), nullptr, 0, true, true);
  if (n >= 0 || n < -(context_size - max_tokens)) return context_full;
  std::vector<llama_token> tokens(-n);
  if (llama_tokenize(vocab, prompt.data(), prompt.size(), tokens.data(), tokens.size(), true, true) != -n) {
    return error;
  }

  const auto request = common_json::parse(options);
  const auto& schema = request.contains("jsonSchema") ? request.at("jsonSchema") : request;
  auto sample = [&](const char* key, double fallback, double low, double high) -> float {
    const double value = request.value(key, fallback);
    return static_cast<float>(std::isfinite(value) ? std::clamp(value, low, high) : fallback);
  };
  auto params = llama_context_default_params();
  params.n_ctx = context_size;
  params.n_batch = batch_size;
  params.n_ubatch = batch_size;
  params.n_threads = params.n_threads_batch = stream.threads();
  if (env->ExceptionCheck()) return error;
  params.abort_callback = is_cancelled;
  params.abort_callback_data = cancel;
  params.no_perf = true;
  const std::unique_ptr<llama_context, decltype(&llama_free)> context(
      llama_init_from_model(model, params), llama_free);
  if (!context) return error;

  const std::unique_ptr<llama_sampler, decltype(&llama_sampler_free)> sampler(
      llama_sampler_chain_init(llama_sampler_chain_default_params()), llama_sampler_free);
  if (!sampler) return error;
  if (!schema.empty()) {
    const std::string grammar = json_schema_to_grammar(schema, true);
    if (grammar.empty()) return error;
    auto* constrained = llama_sampler_init_grammar(vocab, grammar.c_str(), "root");
    if (!constrained) return error;
    llama_sampler_chain_add(sampler.get(), constrained);
  }
  // Preserve greedy tool routing unless the caller explicitly selects sampling.
  const bool custom = request.contains("temperature") || request.contains("top_p") || request.contains("repeat_penalty")
      || request.contains("presence_penalty") || request.contains("top_k") || request.contains("min_p");
  if (!custom && options.find("\"oneOf\"") != std::string::npos) {
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_greedy());
  } else {
    const float penalty = sample("repeat_penalty", 1.05, 1.0, 1.4);
    const float temp = sample("temperature", 0.3, 0.0, 1.5);
    const float presence = sample("presence_penalty", 0.0, 0.0, 2.0);
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 32, penalty, 0.0f, presence));
    const double top_k = request.value("top_k", 0.0);
    const int k = std::isfinite(top_k) ? static_cast<int>(std::clamp(top_k, 0.0, 100.0)) : 0;
    if (k > 0) llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_k(k));
    llama_sampler_chain_add(sampler.get(), llama_sampler_init_top_p(sample("top_p", 0.8, 0.1, 1.0), 1));
    const float min_p = sample("min_p", 0.0, 0.0, 1.0);
    if (min_p > 0) llama_sampler_chain_add(sampler.get(), llama_sampler_init_min_p(min_p, 1));
    if (temp > 0) llama_sampler_chain_add(sampler.get(), llama_sampler_init_temp(temp));
    llama_sampler_chain_add(sampler.get(), temp > 0 ? llama_sampler_init_dist(LLAMA_DEFAULT_SEED)
                                                   : llama_sampler_init_greedy());
  }

  int active_threads = params.n_threads;
  auto decode = [&](llama_token* batch, int count) {
    const int threads = stream.threads();
    if (env->ExceptionCheck() || is_cancelled(cancel)) return false;
    if (threads != active_threads) {
      llama_set_n_threads(context.get(), threads, threads);
      active_threads = threads;
    }
    return llama_decode(context.get(), llama_batch_get_one(batch, count)) == 0;
  };
  for (size_t offset = 0; offset < tokens.size(); offset += batch_size) {
    const int count = std::min<size_t>(batch_size, tokens.size() - offset);
    if (!decode(tokens.data() + offset, count)) return is_cancelled(cancel) ? aborted : error;
  }

  for (int i = 0; i < max_tokens; ++i) {
    if (is_cancelled(cancel)) return aborted;
    auto token = llama_sampler_sample(sampler.get(), context.get(), -1);
    if (token == LLAMA_TOKEN_NULL) return error;
    if (llama_vocab_is_eog(vocab, token)) return stream.flush(true) ? stop : error;
    if (!stream.append(vocab, token)) return error;
    if (i + 1 < max_tokens && !decode(&token, 1)) return is_cancelled(cancel) ? aborted : error;
  }
  return stream.flush(true) ? length : error;
}
}  // namespace

extern "C" JNIEXPORT jlong JNICALL
Java_app_dayrhythm_mobile_NativeLlm_createCancellation(JNIEnv*, jclass) {
  return reinterpret_cast<jlong>(new (std::nothrow) Cancellation(false));
}

extern "C" JNIEXPORT void JNICALL
Java_app_dayrhythm_mobile_NativeLlm_cancel(JNIEnv*, jclass, jlong cancellation) {
  reinterpret_cast<Cancellation*>(cancellation)->store(true, std::memory_order_relaxed);
}

extern "C" JNIEXPORT void JNICALL
Java_app_dayrhythm_mobile_NativeLlm_destroyCancellation(JNIEnv*, jclass, jlong cancellation) {
  delete reinterpret_cast<Cancellation*>(cancellation);
}

extern "C" JNIEXPORT jlong JNICALL
Java_app_dayrhythm_mobile_NativeLlm_load(JNIEnv* env, jclass, jstring path, jlong cancellation) {
  try {
    const char* chars = env->GetStringUTFChars(path, nullptr);
    if (!chars) return 0;
    auto release = [&](const char* p) { env->ReleaseStringUTFChars(path, p); };
    const std::unique_ptr<const char, decltype(release)> file(chars, release);
    static std::once_flag backend;
    std::call_once(backend, llama_backend_init);
    auto params = llama_model_default_params();
    params.n_gpu_layers = 0;
    params.progress_callback = [](float, void* flag) { return !is_cancelled(flag); };
    params.progress_callback_user_data = reinterpret_cast<Cancellation*>(cancellation);
    if (is_cancelled(params.progress_callback_user_data)) return 0;
    return reinterpret_cast<jlong>(llama_model_load_from_file(file.get(), params));
  } catch (...) {
    return 0;
  }
}

extern "C" JNIEXPORT void JNICALL
Java_app_dayrhythm_mobile_NativeLlm_unload(JNIEnv*, jclass, jlong model) {
  llama_model_free(reinterpret_cast<llama_model*>(model));
}

extern "C" JNIEXPORT jint JNICALL
Java_app_dayrhythm_mobile_NativeLlm_generate(JNIEnv* env, jclass, jlong model, jlong cancellation,
    jbyteArray prompt, jbyteArray options, jint context_size, jint max_tokens, jobject callback) {
  try {
    const std::string prompt_bytes = read_bytes(env, prompt);
    if (env->ExceptionCheck()) return error;
    const std::string option_bytes = read_bytes(env, options);
    if (env->ExceptionCheck()) return error;
    Stream stream(env, callback);
    if (!stream.ready()) return error;
    return generate(env, reinterpret_cast<llama_model*>(model), reinterpret_cast<Cancellation*>(cancellation),
                    prompt_bytes, option_bytes, context_size, max_tokens, stream);
  } catch (...) {
    return error;
  }
}
