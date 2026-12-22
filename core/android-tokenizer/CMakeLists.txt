include(FetchContent)

set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(CMAKE_CXX_VISIBILITY_PRESET hidden)
set(CMAKE_VISIBILITY_INLINES_HIDDEN ON)
set(SPM_ENABLE_SHARED OFF CACHE BOOL "" FORCE)
set(SPM_ENABLE_TCMALLOC OFF CACHE BOOL "" FORCE)
set(SPM_BUILD_TEST OFF CACHE BOOL "" FORCE)
FetchContent_Declare(sentencepiece
  URL https://codeload.github.com/google/sentencepiece/tar.gz/refs/tags/v0.2.1
  URL_HASH SHA256=c1a59e9259c9653ad0ade653dadff074cd31f0a6ff2a11316f67bee4189a8f1b
)
FetchContent_GetProperties(sentencepiece)
if(NOT sentencepiece_POPULATED)
  FetchContent_Populate(sentencepiece)
  add_subdirectory(${sentencepiece_SOURCE_DIR} ${sentencepiece_BINARY_DIR} EXCLUDE_FROM_ALL)
endif()

# SentencePiece's bundled protobuf uses Android logging in every static-library consumer.
target_link_libraries(sentencepiece-static INTERFACE log)
target_sources(dayrhythm_core PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/tokenizer_jni.cpp")
target_include_directories(dayrhythm_core PRIVATE ${sentencepiece_SOURCE_DIR}/src)
target_link_libraries(dayrhythm_core PRIVATE sentencepiece-static)
target_link_options(dayrhythm_core PRIVATE "LINKER:--exclude-libs,libsentencepiece.a")
