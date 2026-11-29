# Graph Report - DayRhythm  (2026-11-29)

## Corpus Check
- 472 files · ~427,152 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 65 file(s) not represented in the graph (top: .csv 37, .xml 18, (none) 4)

## Summary
- 3625 nodes · 13648 edges · 114 communities (97 shown, 17 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 118 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b7f2cac8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- lifeRhythmEngine.ts
- TaskSoundCategory
- MainActivity.java
- firebase.ts
- getDateIsoInTimeZone
- react
- core.py
- TravelState
- DesignSystemGenerator
- design_system.py
- formatMinutes12h
- validate_data.py
- package.json
- search
- DayRhythmSyncService
- .generate
- MainActivity
- QuietModeType
- generate_design_system
- BackgroundServices
- android.content.Context
- android.webkit.JavascriptInterface
- FloatingPiPCapsule.tsx
- useCoreStates.ts
- modals/types.ts
- useSpircAndAlarmsListener.ts
- dayrhythm.ts
- search_stack
- MainForm
- GeminiAssistantView.tsx
- server/config.ts
- spirc_codec.cpp
- preview.py
- BackgroundServices.cs
- CapsuleStatePayload
- updateCheckService.ts
- validateScheduleProposal.ts
- CloudSignalClient
- sunlightEngine.ts
- formatMinutes12h
- transport.ts
- NativeAlertPayload
- MobilePreviewView.tsx
- GitHubUpdater
- DayRhythmMenuColorTable
- registerGeminiRoutes
- SecondaryMonitorToastForm
- LayeredWindowHelper.ApplyPremultipliedBitmap
- migrate.mjs
- useGmailFetcher.ts
- hydrateDriveBackup.ts
- WorkspaceSidebar.tsx
- spirc_wire.ts
- DesktopCapsuleForm
- googleCalendarAuth.ts
- timelineBuilder.ts
- useRemindersEffect.ts
- MedicationConsumptionChart.tsx
- useCalendarTaskExecutors.ts
- formatTime24To12h
- test_relevance_evaluator.py
- UI/UX Pro Max - Design Intelligence
- useNativeLiveStatusEffect.ts
- wrap1440
- security.ts
- HydrationWeeklyChart.tsx
- useTimelineDrag.ts
- compilerOptions
- TravelModeModal.tsx
- scheduleEngine.ts
- Root Cause Tracing
- Systematic Debugging
- SecondaryScreenAlert.tsx
- ErrorBoundary
- codec.ts
- Condition-Based Waiting
- CatalogRefreshTest
- steps
- SpircWireCodec
- cloudflare-worker/package.json
- Pre-Delivery Checklist (canonical — the only one)
- Quick Reference
- Defense-in-Depth Validation
- _style_is_dark_primary
- _TagCollector
- jobs
- compilerOptions
- UserSettings
- scripts
- GeminiWidgetProvider.java
- env
- remote_ws_url
- with
- LifeProfile
- useDashboardController
- callParser.ts
- test_skill_script_paths.py
- DayRhythm Design System & Craft Guidelines
- useTimelineModel
- CatalogSummaryLineEndingsTest
- TokenCliTest
- tools.ts
- TestStackFlagWithDesignSystem
- RtlCliTest
- publish-release
- DayRhythm (إيقاع اليوم) - Product Context
- DayRhythm.csproj
- build-android-apk
- DayRhythm Security Specification (Phase 0: Payload-First Security TDD)
- AGENTS.md
- find-polluter.sh

## God Nodes (most connected - your core abstractions)
1. `react` - 185 edges
2. `LifeProfile` - 155 edges
3. `MedicationItem` - 118 edges
4. `DynamicHabit` - 100 edges
5. `formatMinutes12h()` - 99 edges
6. `ScheduleBlock` - 97 edges
7. `MemoryItem` - 93 edges
8. `QuietModeType` - 90 edges
9. `CreativeActivityItem` - 84 edges
10. `TaskSoundCategory` - 83 edges

## Surprising Connections (you probably didn't know these)
- `registerGeminiRoutes()` --calls--> `sanitizeGeminiOutputText()`  [EXTRACTED]
  server/geminiRoutes.ts → src/services/geminiSanitizer/callParser.ts
- `executeGeminiChatStream()` --calls--> `sanitizeGeminiOutputText()`  [EXTRACTED]
  server/geminiRoutes.ts → src/services/geminiSanitizer/callParser.ts
- `normalizeGeminiHistory()` --calls--> `sanitizeGeminiOutputText()`  [EXTRACTED]
  server/geminiRoutes.ts → src/services/geminiSanitizer/callParser.ts
- `registerGeminiRoutes()` --calls--> `extractPendingProposalFromFunctionCalls()`  [EXTRACTED]
  server/geminiRoutes.ts → src/services/geminiSanitizer/proposalExtractor.ts
- `executeGeminiChatStream()` --calls--> `extractPendingProposalFromFunctionCalls()`  [EXTRACTED]
  server/geminiRoutes.ts → src/services/geminiSanitizer/proposalExtractor.ts

## Import Cycles
- 2-file cycle: `src/services/geminiSanitizer/callParser.ts -> src/services/geminiSanitizer/callRecovery.ts -> src/services/geminiSanitizer/callParser.ts`
- 2-file cycle: `src/services/gemini/chatNonStreamAndSearch.ts -> src/services/gemini/chatStream.ts -> src/services/gemini/chatNonStreamAndSearch.ts`
- 2-file cycle: `src/engines/prayer/astronomy.ts -> src/engines/prayer/formatting.ts -> src/engines/prayer/astronomy.ts`
- 2-file cycle: `src/engines/prayer/astronomy.ts -> src/engines/prayer/locations.ts -> src/engines/prayer/astronomy.ts`

## Communities (114 total, 17 thin omitted)

### Community 0 - "lifeRhythmEngine.ts"
Cohesion: 0.27
Nodes (38): getSpecialFastDay(), formatMinutes24h(), parseIsoToTimeZoneInfo(), parseTime24Minutes(), getHabitAnchorWindow(), ResolvedMedicationDaySchedule, ResolvedMedicationDose, ResolveMedicationDosesOptions (+30 more)

### Community 1 - "TaskSoundCategory"
Cohesion: 0.05
Nodes (81): ApplyRemoteCtx, handleSanctuaryAlert(), PresentAlertParams, presentAudioAlert(), cancelSnoozeTimersForTarget(), cancelTargetAlarms(), snoozeTargetMap, useAlertSnoozeHandler() (+73 more)

### Community 3 - "firebase.ts"
Cohesion: 0.09
Nodes (92): firebase, DEFAULT_SOUND_REPEATS, DEFAULT_LIFE_PROFILE, DEFAULT_MEMORIES, sanitizeChatMessageId(), subscribeChatMessages(), upsertChatMessageRecord(), VALID_CHAT_MODES (+84 more)

### Community 4 - "getDateIsoInTimeZone"
Cohesion: 0.08
Nodes (55): applyRemoteListsAndHydration(), useClockAndNativeAuthEffects(), UseClockAndNativeAuthEffectsParams, readMigratedStorageBundle(), useCreativeHandlers(), UseCreativeHandlersParams, useHabitHandlers(), UseHabitHandlersParams (+47 more)

### Community 5 - "react"
Cohesion: 0.10
Nodes (43): lucide-react, react, ConfirmActionModals(), ContextBar(), CreateEventModal(), CreateEventTimePicker(), CreativeAndGmailSection(), formatDurationLabel() (+35 more)

### Community 6 - "core.py"
Cohesion: 0.04
Nodes (29): BM25, _contains_phrase(), detect_domain(), _domain_keywords(), _exact_match_diagnostic(), _exact_row_identity(), _file_signature(), _get_bm25() (+21 more)

### Community 7 - "TravelState"
Cohesion: 0.12
Nodes (58): ApplyAppSettingsCtx, applyAppSettingsPatch(), ApplyRemoteFullCtx, applyRemotePayload(), ApplyRemoteListsCtx, HydrateDriveCtx, mergeSyncedRhythmPayloads(), useApplyRemoteAndLanSync() (+50 more)

### Community 8 - "DesignSystemGenerator"
Cohesion: 0.05
Nodes (22): ansi_ljust(), _contrast_ratio(), _derive_dark_palette(), DesignSystemGenerator, _filter_anti_patterns_for_mode(), format_ascii_box(), add_wrapped(), wrap_text() (+14 more)

### Community 9 - "design_system.py"
Cohesion: 0.06
Nodes (12): _detect_page_type(), format_page_override_md(), format_tokens_dtcg(), _generate_intelligent_overrides(), persist_design_system(), _write_persisted_file(), write_preview_html(), format_output() (+4 more)

### Community 10 - "formatMinutes12h"
Cohesion: 0.13
Nodes (47): computeDailyRhythmPlan(), DYNAMIC_HABIT_ANCHOR_LABELS, CacheEntry, formatServerIsoTo12h(), getCairoNowTime12(), getCairoTodayIso(), getFromCache(), localGeminiCache (+39 more)

### Community 11 - "validate_data.py"
Cohesion: 0.07
Nodes (43): read_rows(), TestAccessibilityGuidance, TestChartsTypographyAndIcons, TestCurrentReactGuidance, TestSemanticColors, _catalog_date(), _check_app_interface_contract(), _check_catalog_contract() (+35 more)

### Community 12 - "package.json"
Cohesion: 0.04
Nodes (56): dependencies, dotenv@^17.2.3, express@^4.21.2, firebase@^13.4.0, @fontsource/plus-jakarta-sans@^5.3.0, framer-motion@^14.14.0, @google/genai@^3.6.0, @googleapis/calendar@^20.2.0 (+48 more)

### Community 13 - "search"
Cohesion: 0.04
Nodes (14): _normalize_rtl_level(), _rtl_row_filter(), search(), _style_search_destination(), TestSearchDomains, TestFormErrorHandling, ux_rows(), TestImeGuidance (+6 more)

### Community 14 - "DayRhythmSyncService"
Cohesion: 0.08
Nodes (4): DayRhythmSyncService, WebSocketListener, BroadcastReceiver, ConnectivityManager.NetworkCallback

### Community 15 - ".generate"
Cohesion: 0.06
Nodes (12): _resolve_dial(), apply_decision_rules(), _object_without_duplicates(), parse_decision_rules(), _validate_action(), read_rows(), split_values(), style_identities() (+4 more)

### Community 16 - "MainActivity"
Cohesion: 0.08
Nodes (5): MainActivity, WebChromeClient, WebChromeClient, WebViewClient, WebViewClient

### Community 17 - "QuietModeType"
Cohesion: 0.12
Nodes (53): FastingExemption, TravelDeferrableCategory, TravelDurationMode, TravelGroup, AppSettingsPatch, MedicationFastingPolicyUpdate, SanctuarySilenceModeOption, SettingsDiffItem (+45 more)

### Community 18 - "generate_design_system"
Cohesion: 0.05
Nodes (17): build_design_tokens(), _css_font_family(), _flatten_tokens(), format_tokens_css(), generate_design_system(), _resolve_token_reference(), _root_block(), _token_color_entries() (+9 more)

### Community 19 - "BackgroundServices"
Cohesion: 0.09
Nodes (9): AppConfig, BackgroundServices, LatestUpdate, ReleaseUpdateInfo, DownloadUrl, HtmlUrl, Tag, Version (+1 more)

### Community 21 - "android.webkit.JavascriptInterface"
Cohesion: 0.08
Nodes (3): LocalSqliteStore, Object, NativeCore

### Community 22 - "FloatingPiPCapsule.tsx"
Cohesion: 0.07
Nodes (40): accentClass(), bridge(), CapsuleQueueItem, CapsuleState, DesktopCapsule(), EMPTY_STATE, formatNumericCountdown(), liveClock() (+32 more)

### Community 23 - "useCoreStates.ts"
Cohesion: 0.10
Nodes (40): sanitizeLifeProfile(), VALID_SANCTUARY_SILENCE_MODES, sanitizeSunlightSettings(), AppBaseState, useAppBaseState(), useAppController(), AppDeviceAndCapsuleLayer, useAppDeviceAndCapsuleLayer() (+32 more)

### Community 24 - "modals/types.ts"
Cohesion: 0.10
Nodes (21): AppModals(), LogoPickerModalProps, LOGO_CONCEPTS, LogoConceptOption, SecondaryModals(), FloatingPiPCapsule, FloatingPiPProps, LifeProfileModal (+13 more)

### Community 25 - "useSpircAndAlarmsListener.ts"
Cohesion: 0.13
Nodes (20): useBatteryTelemetryEffect(), UseBatteryTelemetryEffectParams, useSpircAndAlarmsListener(), publishPhoneBatteryTelemetry(), publishWorkspaceSyncSignal(), useDeviceSync(), UseDeviceSyncParams, UseDeviceSyncResult (+12 more)

### Community 26 - "dayrhythm.ts"
Cohesion: 0.07
Nodes (44): AR_WEEKDAYS, computeTomorrowAlert(), normalizeEvSig(), CATEGORY_RULES, GmailDirectResult, useGpsLocationSync(), UseGpsLocationSyncParams, useRhythmDerivedState() (+36 more)

### Community 27 - "search_stack"
Cohesion: 0.07
Nodes (9): _exact_stack_identifier(), search_stack(), _valid_max_results(), TestDiagnosticsContracts, _rows(), TestNativeDesktopStackFreshness, TestTextLayoutRetrieval, _rows() (+1 more)

### Community 29 - "GeminiAssistantView.tsx"
Cohesion: 0.07
Nodes (46): ChatComposer(), ARCHIVE_STOPWORDS, buildLongTermChatContext(), buildNormalizedHistory(), normalizeArabicSearchText(), readChatOfflineQueue(), writeChatOfflineQueue(), ChatMessageList() (+38 more)

### Community 30 - "server/config.ts"
Cohesion: 0.10
Nodes (36): express, @google/genai, registerCalendarRoutes(), CalendarActionProposal, computeCairoEventRange(), corsMiddleware(), CreativeActivityActionProposal, DAYRHYTHM_SYSTEM_INSTRUCTION (+28 more)

### Community 31 - "spirc_codec.cpp"
Cohesion: 0.11
Nodes (18): dr_spirc_frame_t, Java_app_dayrhythm_mobile_NativeCore_encodeSpircFrame(), Java_app_dayrhythm_mobile_NativeCore_lamportWins(), alloc_cstr(), dr_free(), dr_lamport_wins(), dr_spirc_decode(), dr_spirc_encode() (+10 more)

### Community 32 - "preview.py"
Cohesion: 0.08
Nodes (18): _button_outline_text_color(), resolve_preview_locale(), safe_slug(), _attr(), _css_color(), _css_font(), format_preview_html(), _format_ratio() (+10 more)

### Community 34 - "CapsuleStatePayload"
Cohesion: 0.06
Nodes (34): CapsuleQueueItem, clockLabel, countdownText, durationSeconds, emoji, isNow, isUrgent, statusLabel (+26 more)

### Community 35 - "updateCheckService.ts"
Cohesion: 0.11
Nodes (28): LifeProfileModalShell(), PWAInstallButton(), PWAInstallButtonProps, detectIsMobileEnvironment(), TopBar(), TopBarProps, TopBarUpdateBanner(), BeforeInstallPromptEvent (+20 more)

### Community 36 - "validateScheduleProposal.ts"
Cohesion: 0.16
Nodes (36): UseWorkspaceActionsParams, PendingProposal, ProposalActionLists(), PendingProposal, ProposalConfirmBlock(), GeminiAssistantViewProps, MEMORY_CATEGORIES, QUICK_ACTION_CHIPS (+28 more)

### Community 38 - "sunlightEngine.ts"
Cohesion: 0.11
Nodes (27): computeSunlightSessionsWithCloud(), SUNLIGHT_SETTINGS_STORAGE_KEY, SunlightCardProps, buildZoneGradient(), EXPOSURE_OPTIONS, SESSION_ORDER, SESSION_ZONES, SKIN_TONE_OPTIONS (+19 more)

### Community 39 - "formatMinutes12h"
Cohesion: 0.09
Nodes (52): framer-motion, DayTimelineView(), getStoredShowSystemEvents(), BlockEditorSheet(), formatCompactGapDuration(), FreeGapSlot(), FreeGapSlotProps, PeriodFocusView() (+44 more)

### Community 40 - "transport.ts"
Cohesion: 0.12
Nodes (21): useGeminiConnection(), handleResetApiKey(), handleSaveApiKey(), GeminiApiKeySection(), handleResetGeminiKey(), handleSaveGeminiKey(), handleTestGeminiKey(), ApiJsonResult (+13 more)

### Community 41 - "NativeAlertPayload"
Cohesion: 0.07
Nodes (19): NativeAlertPayload, category, cupSizeMl, description, durationSeconds, emoji, id, isContinuous (+11 more)

### Community 42 - "MobilePreviewView.tsx"
Cohesion: 0.27
Nodes (21): AndroidPermissionsCard(), GpsAndHardwareSection(), LiveAlertsSection(), PersistentCountdownToggleCard(), LEAD_MINUTE_OPTIONS, MobilePreviewViewProps, MobilePreviewView(), QUIET_MODE_LABELS (+13 more)

### Community 43 - "GitHubUpdater"
Cohesion: 0.11
Nodes (3): GitHubUpdater, UpdateInfo, UpdateCheckWorker

### Community 44 - "DayRhythmMenuColorTable"
Cohesion: 0.07
Nodes (16): DayRhythmMenuColorTable, CheckBackground, CheckPressedBackground, CheckSelectedBackground, ImageMarginGradientBegin, ImageMarginGradientEnd, ImageMarginGradientMiddle, MenuBorder (+8 more)

### Community 45 - "registerGeminiRoutes"
Cohesion: 0.15
Nodes (26): formatServerIsoTo12h(), getCairoTodayIso(), getGeminiClient(), registerGeminiRoutes(), buildChatCacheKey(), buildChatSystemInstruction(), buildMapsCacheKey(), buildSearchCacheKey() (+18 more)

### Community 46 - "SecondaryMonitorToastForm"
Cohesion: 0.11
Nodes (5): NetworkClock, SecondaryMonitorToastForm, CreateParams, HitButton, ShowWithoutActivation

### Community 47 - "LayeredWindowHelper.ApplyPremultipliedBitmap"
Cohesion: 0.16
Nodes (5): LayeredWindowHelper, BLENDFUNCTION, POINT, SIZE, NativeCore

### Community 48 - "migrate.mjs"
Cohesion: 0.08
Nodes (20): backup, backupPath, computedSha, entities, rawBytes, rootDir, shaPath, workerUrl (+12 more)

### Community 49 - "useGmailFetcher.ts"
Cohesion: 0.18
Nodes (21): fetchGmailDigestDirectClient(), sanitizeRhythmPayload(), useAutoBackupEffects(), useCalendarFetcher(), useGmailAndWorkspace(), UseGmailFetcherParams, useInitialCloudSettingsLoader(), loadCloudSettings() (+13 more)

### Community 50 - "hydrateDriveBackup.ts"
Cohesion: 0.10
Nodes (35): hydrateDriveBackup(), sanitizeTravelState(), useCloudSyncHandlers(), useDriveSync(), sanitizeDoseKeysList(), sanitizeMedicationFastingPolicy(), sanitizeMedicationId(), sanitizeMedicationItem() (+27 more)

### Community 51 - "WorkspaceSidebar.tsx"
Cohesion: 0.14
Nodes (14): useAppScheduleDerived(), useBaseLiveBlocks(), WorkspaceSidebarLists(), SanctuaryGpsMemorySection(), MEMORY_CATEGORIES, MemoryItemCard(), MemoryItemCardProps, formatIsoTo12h() (+6 more)

### Community 52 - "spirc_wire.ts"
Cohesion: 0.18
Nodes (14): ClusterDO, Env, fetch(), resolveUid(), decodeSpircFrame(), encodeSpircFrame(), lamportWins(), SpircFrame (+6 more)

### Community 53 - "DesktopCapsuleForm"
Cohesion: 0.19
Nodes (3): DesktopCapsuleForm, CreateParams, ShowWithoutActivation

### Community 54 - "googleCalendarAuth.ts"
Cohesion: 0.07
Nodes (62): App(), AppShell(), useAuthAndWorkspaceInit(), CloudBackupCapsuleSection(), boot(), applyFreshAccessToken(), initCalendarAuth(), observeFirebaseUser() (+54 more)

### Community 55 - "timelineBuilder.ts"
Cohesion: 0.19
Nodes (31): vitest, handleCommitBlockChange(), clamp(), computeScientificHydration(), computeFreeWindows(), findFreeTimeSlotsForToday(), getFreeWindowPeriodLabelAr(), resolveWeekdayFromIso() (+23 more)

### Community 56 - "useRemindersEffect.ts"
Cohesion: 0.19
Nodes (20): addDismissedKeys(), buildOccurrenceKey(), CLOCK_DRIFT_TOLERANCE_MS, DISMISSED_KEYS_STORAGE_KEY, FIRED_KEYS_STORAGE_KEY, hasFiredInSession(), isLiveTransition(), isOccurrenceDismissed() (+12 more)

### Community 57 - "MedicationConsumptionChart.tsx"
Cohesion: 0.22
Nodes (18): MedicationConsumptionChart(), MedicationRefillForecast(), MedicationRefillForecastItem, addDaysUtc(), AR_SHORT_MONTHS, AR_WEEKDAYS, ConsumptionTooltip(), DayConsumptionPoint (+10 more)

### Community 58 - "useCalendarTaskExecutors.ts"
Cohesion: 0.23
Nodes (13): applyOfflineActionsToBlocks(), executeCalendarDirect(), executeTasksDirect(), useCalendarTaskExecutors(), useWorkspaceActions(), computeEventRangeInTimeZone(), GOOGLE_SESSION_EXPIRED_AR, isNetworkFailure() (+5 more)

### Community 59 - "formatTime24To12h"
Cohesion: 0.24
Nodes (13): ChartLoadingFallback(), DeleteMedModal(), MedicationAddForm(), MedicationAdvancedFields(), MedicationEditAdvanced(), MedicationEditForm(), MedicationItemCard(), MedicationItemFooter() (+5 more)

### Community 60 - "test_relevance_evaluator.py"
Cohesion: 0.12
Nodes (3): TestFixtureValidation, TestMetricMath, TestThresholdGate

### Community 61 - "UI/UX Pro Max - Design Intelligence"
Cohesion: 0.11
Nodes (18): Before Delivering App UI, Example Workflow, If a search returns 0 results, Output Formats, Query Contract, Rule Categories by Priority, Running the search tool, Step 1: Analyze User Requirements (+10 more)

### Community 62 - "useNativeLiveStatusEffect.ts"
Cohesion: 0.14
Nodes (21): buildTrack(), resolveEmoji(), cleanCompactNote(), formatCompactTimeRange(), sanitizeEmojis(), resolveScheduleEmojiPair(), useNativeLiveStatusEffect(), BlockDisplayInfo (+13 more)

### Community 63 - "wrap1440"
Cohesion: 0.23
Nodes (16): buildPrayerBlockedWindows(), distributeCupsAvoidingPrayers(), findNearestUnblockedMinute(), getFreeLinearIntervals(), isMinuteInBlockedWindows(), LinearInterval, PrayerBlockedWindow, resolvePostPrayerDuration() (+8 more)

### Community 64 - "security.ts"
Cohesion: 0.18
Nodes (14): CertCacheEntry, createRateLimiter(), check(), middleware(), decodeBase64UrlJson(), extractBearerToken(), FIREBASE_PROJECT_ID, getGooglePublicCerts() (+6 more)

### Community 65 - "HydrationWeeklyChart.tsx"
Cohesion: 0.42
Nodes (7): WeeklyHydrationSvg(), ChartPoint, CustomTooltipProps, HydrationWeeklyChartProps, WeeklyHydrationTooltip(), HydrationWeeklyChart(), HEAT_EXCEEDANCE_TEMP_C

### Community 66 - "useTimelineDrag.ts"
Cohesion: 0.09
Nodes (27): createDayYMapper(), mapSlices(), minToY(), DayYMapper, Segment, SLEEP_CAP_PX, getFreeGaps(), hasLockedBetween() (+19 more)

### Community 67 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 68 - "TravelModeModal.tsx"
Cohesion: 0.23
Nodes (10): vaul, addDaysIso(), CATEGORY_ITEMS, DURATION_CHIPS, normalizeDurationMode(), useIsMobileViewport(), TravelSections(), TravelModeModal() (+2 more)

### Community 69 - "scheduleEngine.ts"
Cohesion: 0.13
Nodes (25): useIsMobileViewport(), LifeProfileModal(), commitDraft(), getSanitizedDraft(), handleClose(), handleNumericBlur(), handleSave(), updateDraft() (+17 more)

### Community 70 - "Root Cause Tracing"
Cohesion: 0.12
Nodes (15): 1. Observe the Symptom, 2. Find Immediate Cause, 3. Ask: What Called This?, 4. Keep Tracing Up, 5. Find Original Trigger, Adding Stack Traces, Finding Which Test Causes Pollution, Key Principle (+7 more)

### Community 71 - "Systematic Debugging"
Cohesion: 0.12
Nodes (15): Common Rationalizations, Overview, Phase 1: Root Cause Investigation, Phase 2: Pattern Analysis, Phase 3: Hypothesis and Testing, Phase 4: Implementation, Quick Reference, Red Flags - STOP and Follow Process (+7 more)

### Community 72 - "SecondaryScreenAlert.tsx"
Cohesion: 0.15
Nodes (12): @fontsource/cairo@^5.3.0, @fontsource/jetbrains-mono@^5.3.0, react-dom@^19.0.1, @fontsource/cairo, @fontsource/jetbrains-mono, react-dom, AlertPayload, Bridge (+4 more)

### Community 73 - "ErrorBoundary"
Cohesion: 0.23
Nodes (7): AppDashboardTab(), AppMainTabs(), GeminiAssistantView, MobilePreviewView, OverlaySimulatorView, AppControllerModel, ErrorBoundary

### Community 74 - "codec.ts"
Cohesion: 0.20
Nodes (13): connectSpircCluster(), clearHeartbeat(), connect(), toWsUrl(), encodeSpircFrame(), lamportWins(), SpircFrame, textDecoder (+5 more)

### Community 75 - "Condition-Based Waiting"
Cohesion: 0.15
Nodes (12): Common Mistakes, Condition-Based Waiting, Core Pattern, waitForEvent(), waitForEventCount(), waitForEventMatch(), Implementation, Overview (+4 more)

### Community 77 - "steps"
Cohesion: 0.21
Nodes (15): steps, steps, steps, test-cpp-core, steps, continue-on-error, if, name (+7 more)

### Community 79 - "cloudflare-worker/package.json"
Cohesion: 0.16
Nodes (13): devDependencies, @cloudflare/workers-types@^5.20261123.1, wrangler@^4.0.0, name, private, scripts, deploy, dev (+5 more)

### Community 80 - "Pre-Delivery Checklist (canonical — the only one)"
Cohesion: 0.15
Nodes (12): Accessibility, Common Rules for Professional UI + Pre-Delivery Checklist, Icons & Visual Elements, Interaction, Interaction (App), Layout, Layout & Spacing, Light/Dark Mode (+4 more)

### Community 81 - "Quick Reference"
Cohesion: 0.15
Nodes (12): 10. Charts & Data (LOW), 1. Accessibility (CRITICAL), 2. Touch & Interaction (CRITICAL), 3. Performance (HIGH), 4. Style Selection (HIGH), 5. Layout & Responsive (HIGH), 6. Typography & Color (MEDIUM), 7. Animation (MEDIUM) (+4 more)

### Community 83 - "Defense-in-Depth Validation"
Cohesion: 0.17
Nodes (11): Applying the Pattern, Defense-in-Depth Validation, Example from Session, Key Insight, Layer 1: Entry Point Validation, Layer 2: Business Logic Validation, Layer 3: Environment Guards, Layer 4: Debug Instrumentation (+3 more)

### Community 84 - "_style_is_dark_primary"
Cohesion: 0.21
Nodes (4): _query_wants_dark(), _resolve_color_mode(), _style_is_dark_primary(), TestModeResolution

### Community 85 - "_TagCollector"
Cohesion: 0.17
Nodes (3): _parse(), _TagCollector, TestPreviewStructure

### Community 86 - "jobs"
Cohesion: 0.17
Nodes (11): name, runs-on, name, needs, runs-on, jobs, build-web-bundle, build-windows-exe (+3 more)

### Community 87 - "compilerOptions"
Cohesion: 0.18
Nodes (10): compilerOptions, lib, module, moduleResolution, noEmit, skipLibCheck, strict, target (+2 more)

### Community 88 - "UserSettings"
Cohesion: 0.18
Nodes (11): UserSettings, AlertsOnSecondaryScreen, AutoLaunch, CapsuleOrientation, CapsulePrivacyMode, CapsuleSize, CapsuleX, CapsuleY (+3 more)

### Community 89 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, build, build:native, clean, dev, lint, preview, start (+3 more)

### Community 92 - "env"
Cohesion: 0.20
Nodes (10): GH_TOKEN, KEY_ALIAS_SECRET, KEY_PASS, KEYSTORE_B64, KEYSTORE_PASS, VITE_APP_VERSION, VITE_GEMINI_API_KEY, VITE_GOOGLE_OAUTH_CLIENT_ID (+2 more)

### Community 93 - "remote_ws_url"
Cohesion: 0.20
Nodes (10): remote_ws_url, on, push, workflow_dispatch, branches, tags, default, description (+2 more)

### Community 94 - "with"
Cohesion: 0.22
Nodes (9): with, distribution, dotnet-version, gradle-version, java-version, name, node-version, path (+1 more)

### Community 97 - "LifeProfile"
Cohesion: 0.11
Nodes (53): buildCapsuleTimerState(), buildExactAlarms(), isMutedByQuietModeAt(), isSilencedAt(), BuildExactAlarmsInput, ExactAlarmEntry, PrayerTimeEntry, collectCapsuleCandidates() (+45 more)

### Community 98 - "useDashboardController"
Cohesion: 0.15
Nodes (7): useDashboardController(), useMedicationsSummary(), useTimelineMoves(), clearAutoPlacedFor(), handleCommitTimelineItemMove(), handleConfirmAutoPlace(), handleMoveTimelineItemToUnplaced()

### Community 99 - "callParser.ts"
Cohesion: 0.46
Nodes (6): extractCallsBalanced(), ExtractedBalancedCall, GEMINI_TOOL_KEYS, ARRAY_TOOL_KEY, parsePythonOrJsonCall(), tryRecoverTool()

### Community 100 - "test_skill_script_paths.py"
Cohesion: 0.38
Nodes (3): resolve(), shipped_invocations(), SkillScriptPathsTest

### Community 101 - "DayRhythm Design System & Craft Guidelines"
Cohesion: 0.29
Nodes (6): 1. Surface Mode & Personality, 2. Color Tokens & Contrast Floor, 3. Typography & Numerical Stability, 4. Motion & Spring Physics, 5. Mobile Touch & Interaction Standards, DayRhythm Design System & Craft Guidelines

### Community 102 - "useTimelineModel"
Cohesion: 0.33
Nodes (5): useTimelineModel(), effectiveStartMin(), getEventCairoDateIso(), isBlockFinishedOrPassed(), resolveCalendarEventText()

### Community 107 - "tools.ts"
Cohesion: 0.47
Nodes (3): GEMINI_CHAT_TOOLS, GEMINI_CORE_TOOLS, GEMINI_SETTINGS_TOOLS

### Community 110 - "publish-release"
Cohesion: 0.40
Nodes (5): publish-release, if, name, needs, runs-on

### Community 111 - "DayRhythm (إيقاع اليوم) - Product Context"
Cohesion: 0.40
Nodes (4): Architecture & Guarantees, Core Surfaces, DayRhythm (إيقاع اليوم) - Product Context, Overview

### Community 112 - "DayRhythm.csproj"
Cohesion: 0.50
Nodes (3): net8.0-windows, Microsoft.Web.WebView2 (1.0.2792.45), Microsoft.NET.Sdk

### Community 113 - "build-android-apk"
Cohesion: 0.50
Nodes (4): name, needs, runs-on, build-android-apk

### Community 114 - "DayRhythm Security Specification (Phase 0: Payload-First Security TDD)"
Cohesion: 0.50
Nodes (3): 1. Data Invariants, 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED), DayRhythm Security Specification (Phase 0: Payload-First Security TDD)

## Knowledge Gaps
- **92 isolated node(s):** `Microsoft.Web.WebView2 (1.0.2792.45)`, `net8.0-windows`, `Microsoft.NET.Sdk`, `LatestUpdate`, `DownloadUrl` (+87 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 867 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `SecondaryMonitorToastForm` connect `SecondaryMonitorToastForm` to `BackgroundServices.cs`, `MainForm`, `NativeAlertPayload`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **What connects `Microsoft.Web.WebView2 (1.0.2792.45)`, `net8.0-windows`, `Microsoft.NET.Sdk` to the rest of the system?**
  _92 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `TaskSoundCategory` be split into smaller, more focused modules?**
  _Cohesion score 0.050980392156862744 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `TaskSoundCategory`, `getDateIsoInTimeZone`, `TravelState`, `package.json`, `FloatingPiPCapsule.tsx`, `useCoreStates.ts`, `modals/types.ts`, `useSpircAndAlarmsListener.ts`, `dayrhythm.ts`, `GeminiAssistantView.tsx`, `updateCheckService.ts`, `validateScheduleProposal.ts`, `sunlightEngine.ts`, `formatMinutes12h`, `transport.ts`, `MobilePreviewView.tsx`, `useGmailFetcher.ts`, `hydrateDriveBackup.ts`, `WorkspaceSidebar.tsx`, `googleCalendarAuth.ts`, `useRemindersEffect.ts`, `MedicationConsumptionChart.tsx`, `useCalendarTaskExecutors.ts`, `formatTime24To12h`, `useNativeLiveStatusEffect.ts`, `HydrationWeeklyChart.tsx`, `useTimelineDrag.ts`, `TravelModeModal.tsx`, `scheduleEngine.ts`, `SecondaryScreenAlert.tsx`, `ErrorBoundary`, `LifeProfile`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `MainActivity.java` be split into smaller, more focused modules?**
  _Cohesion score 0.02608290638099674 - nodes in this community are weakly interconnected._
- **Should `firebase.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09007506255212677 - nodes in this community are weakly interconnected._
- **Should `getDateIsoInTimeZone` be split into smaller, more focused modules?**
  _Cohesion score 0.07686453576864535 - nodes in this community are weakly interconnected._