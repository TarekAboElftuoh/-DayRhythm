cmake_minimum_required(VERSION 3.22)
project(DayRhythmAndroid LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(DR_CORE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../../core")
add_subdirectory("${DR_CORE_DIR}" dayrhythm-core)
