cmake_minimum_required(VERSION 3.18)
project(DayRhythmCore VERSION 2.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(CORE_SOURCES
  src/spirc_codec.cpp
)

if(ANDROID)
  list(APPEND CORE_SOURCES src/jni_bridge.cpp)
  add_library(dayrhythm_core SHARED ${CORE_SOURCES})
  target_include_directories(dayrhythm_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
  target_compile_definitions(dayrhythm_core PRIVATE DR_BUILDING_SHARED=1)
  find_library(log-lib log)
  target_link_libraries(dayrhythm_core PRIVATE ${log-lib})
else()
  # Android builds its tokenizer JNI in android-tokenizer/; this C API serves Windows and the host tests.
  include(cmake/sentencepiece.cmake)
  add_library(DayRhythmCore SHARED ${CORE_SOURCES} src/sp_tokenizer.cpp)
  target_include_directories(DayRhythmCore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
  target_compile_definitions(DayRhythmCore PRIVATE DR_BUILDING_SHARED=1)
  target_include_directories(DayRhythmCore PRIVATE ${DR_SENTENCEPIECE_INCLUDE})
  target_link_libraries(DayRhythmCore PRIVATE sentencepiece-static)

  enable_testing()
  add_executable(dayrhythm_core_test tests/core_test.cpp src/spirc_codec.cpp)
  target_include_directories(dayrhythm_core_test PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/include)
  target_compile_definitions(dayrhythm_core_test PRIVATE DR_STATIC=1)
  add_test(NAME DayRhythmCoreTest COMMAND dayrhythm_core_test)

  add_executable(dayrhythm_tokenizer_test tests/tokenizer_test.cpp src/sp_tokenizer.cpp)
  target_include_directories(dayrhythm_tokenizer_test PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include ${DR_SENTENCEPIECE_INCLUDE})
  target_compile_definitions(dayrhythm_tokenizer_test PRIVATE DR_STATIC=1)
  target_link_libraries(dayrhythm_tokenizer_test PRIVATE sentencepiece-static)
  add_test(NAME DayRhythmTokenizerTest COMMAND dayrhythm_tokenizer_test)
endif()
