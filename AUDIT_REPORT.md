# DayRhythm — تقرير الفحص المعماري والتقني الشامل (`AUDIT_REPORT.md`)

فحص استاتيكي شامل لقاعدة الكود استناداً إلى خريطة [FEATURES.md](file:///c:/Users/Administrator/Downloads/DayRhythm/FEATURES.md) وقواعد المشروع في `AGENTS.md` (بدون تعديل أي كود إنتاجي أو لمس `adhanMinutes` / `prayerDurations`).

---

## 1. الملفات الضخمة (Oversized Files ≥ 250 سطراً)

تنص قاعدة المشروع (`AGENTS.md #11`) على حد `<300` سطر لكل ملف مصدري. أسفر المسح (باستثناء ملفات الاختبار `.test.*` ونواتج البناء) عن:
- **15 ملفاً تتجاوز الحد (`>= 300` سطر)** — مخالفة صريحة للقاعدة.
- **62 ملفاً في منطقة الخطر (`250–299` سطر)** — مرشحة للتضخم عند أي تعديل قادم (المجموع: **77 ملفاً `>= 250` سطر**).

### أ) الملفات التي تتجاوز 300 سطر (`>= 300` سطر) مع خطة التقسيم

| السطور | الملف | خطة التقسيم المقترحة |
| :---: | :--- | :--- |
| **2141** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/DayRhythmSyncService.java` | فصل إلى 4 فئات: `SpircSyncClient.java` (اتصال WebSocket وترميز الإطارات)، `LiveStatusNotificationBuilder.java` (بناء إشعار العدّاد وتنبيه OxygenOS)، `BatteryChargeMonitor.java` (مراقبة البطارية وحلقة الشحن 90%)، وإبقاء `DayRhythmSyncService.java` كمنسّق Service فقط. |
| **1986** | `server/geminiRoutes.ts` | تقسيم حسب المسار إلى: `server/routes/geminiChatRoutes.ts` (`/api/chat`, `/api/chat/stream`)، `server/routes/geminiGroundingRoutes.ts` (`/api/maps*`, `/api/search*`)، `server/routes/gmailDigestRoutes.ts` (`/api/gmail/digest`)، و`server/routes/geminiStatus.ts`. |
| **1619** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/ReminderAlarmReceiver.java` | فصل إلى: `ExactAlarmScheduler.java` (جدولة `AlarmManager.setAlarmClock`)، `AlarmAudioEngine.java` (تشغيل الرنين والاهتزاز وAudioFocus)، `QuickActionProcessor.java` (معالجة `ACTION_MARK_DONE`/`ACTION_SNOOZE` وقائمة الانتظار)، و`ReminderAlarmReceiver.java` للاستقبال فقط. |
| **1538** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/MainActivity.java` | فصل واجهة الجسر `@JavascriptInterface` إلى `DayRhythmJsBridge.java`، وصلاحيات النظام إلى `AndroidPermissionsHelper.java`، وتحديثات/إدخال صوتي إلى `VoiceAndWidgetHandler.java`، لإبقاء `MainActivity.java` لدورة حياة الـ Activity والـ WebView فقط. |
| **964** | `native/windows-dotnet/MainForm.cs` | فصل إلى: `WebViewBridgeRouter.cs` (استقبال `WebMessageReceived` وإرسال `ExecuteScriptAsync`)، `TrayAndMenuController.cs` (أيقونة الـ Tray والقائمة)، `UpdateCoordinator.cs` (تحديثات GitHub Web-OTA/EXE)، و`SecondaryAlertCoordinator.cs`. |
| **756** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/CloudSignalClient.java` | فصل طبقة مصادقة/تحديث Token إلى `FirebaseRestAuth.java`، واستعلام/التزام Firestore REST إلى `FirestoreSignalTransport.java`. |
| **739** | `native/windows-dotnet/BackgroundServices.cs` | فصل إلى ملفين مستقلين: `SpircWebSocketService.cs` (اتصال WebSocket وإعادة المحاولة) و`GitHubOtaUpdater.cs` (فحص وتنزيل Web-OTA وEXE). |
| **521** | `server/calendarRoutes.ts` | فصل مسارات التقويم (`/api/calendar/*`) عن مسارات المهام (`/api/tasks/*`) إلى `server/routes/tasksRoutes.ts`. |
| **487** | `native/windows-dotnet/DesktopCapsuleForm.cs` | فصل إدارة قوائم السياق وتفضيلات الموضع/الشاشة إلى `CapsuleWindowPlacement.cs` و`CapsuleContextMenu.cs`. |
| **475** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/AlarmActivity.java` | فصل بناء واجهة شاشة القفل (Card UI views & styles) إلى `AlarmScreenViewBuilder.java` وإبقاء `AlarmActivity.java` لإدارة WakeLock والأزرار. |
| **341** | `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/GitHubUpdater.java` | فصل مقارنة الإصدارات وفحص JSON عن تنزيل وفك ضغط Web-OTA (`WebOtaExtractor.java`). |
| **318** | `broker/cloudflare-worker/src/cluster_do.ts` | فصل تخزين SQLite داخل Durable Object (`doStorage.ts`) عن بث وتوجيه WebSocket (`doSessionRouter.ts`). |
| **301** | `src/app/useCalendarTaskExecutors.ts` | تقسيم إلى `src/app/useCalendarActionExecutor.ts` و`src/app/useTaskActionExecutor.ts`. |
| **301** | `src/components/FloatingPiPCapsule.tsx` | نقل منطق عرض بطاقة الـ Popover وحسابات العرض المصغّر إلى `src/components/pip/CapsuleInlineSurface.tsx`. |
| **300** | `src/components/dashboard/CreateEventTimePicker.tsx` | استخراج `DurationStepper` و`scrubTick` إلى `src/components/dashboard/CreateEventDurationControls.tsx`. |

### ب) الملفات في منطقة التحذير (`250–299` سطر — 62 ملفاً)

- **298–290 سطر:** `src/services/gemini/config.ts` (`298`)، `src/app/useAppSyncWorkspace.ts` (`297`)، `src/services/geminiSanitizer/guardConstraints.ts` (`296`)، `src/app/useAppHealthActions.ts` (`295`)، `src/capsule/DesktopCapsule.tsx` (`294`)، `src/app/useClockAndNativeAuthEffects.ts` (`293`)، `src/components/DayTimelineView.tsx` (`293`)، `src/engines/audio/tones.ts` (`293`)، `src/app/useGmailFetcher.ts` (`291`)، `src/engines/prayer/astronomy.ts` (`291`)، `src/components/dashboard/MedicationItemCard.tsx` (`290`).
- **289–275 سطر:** `src/app/useGpsLocationSync.ts` (`289`)، `src/services/gemini/chatStream.ts` (`289`)، `src/components/dashboard/useTimelineModel.ts` (`284`)، `src/components/gemini/useGeminiChatController.ts` (`284`)، `src/hooks/useBackupActions.ts` (`284`)، `src/components/dashboard/HabitFormModal.tsx` (`283`)، `src/components/timeline/TimelineSheets.tsx` (`282`)، `src/services/googleDriveStorage.ts` (`282`)، `src/app/useFirestoreListeners.ts` (`280`)، `src/engines/rhythm/timelineBuilder.ts` (`280`)، `src/components/gemini/ChatMessageList.tsx` (`278`)، `src/components/timeline/UnplacedTray.tsx` (`278`)، `src/app/useAppDeviceAndCapsuleLayer.ts` (`277`)، `src/app/useAppScheduleAndWorkspaceActions.ts` (`277`)، `src/app/useSettingsPatchHandler.ts` (`276`)، `src/components/timeline/TimeGrid.tsx` (`276`).
- **274–250 سطر:** `src/app/useAudioAlerts.ts` (`274`)، `src/components/timeline/timeGridLayout.ts` (`274`)، `server/config/declarations.ts` (`273`)، `src/services/cloudState/alarms.ts` (`273`)، `src/app/useHabitHandlers.ts` (`271`)، `src/components/SunlightSettingsSection.tsx` (`271`)، `src/app/useRhythmDerivedState.ts` (`270`)، `src/components/dashboard/habitForm/HabitRadialDial.tsx` (`268`)، `src/components/timeline/BlockEditorSheet.tsx` (`268`)، `src/components/timeline/useTimelineDrag.ts` (`268`)، `src/app/useAppSyncCloud.ts` (`265`)، `src/components/dashboard/useDashboardController.ts` (`265`)، `src/components/dashboard/useDayTasks.ts` (`265`)، `src/components/MobilePreviewView.tsx` (`265`)، `src/utils/settingsPatch/fastingHydration.ts` (`265`)، `src/utils/settingsPatch/batteryAndModes.ts` (`262`)، `native/windows-dotnet/CapsuleShared.cs` (`261`)، `src/components/dashboard/ConfirmActionModals.tsx` (`261`)، `src/components/timeline/TimeBlockActiveCard.tsx` (`261`)، `src/components/dashboard/useTimelineMoves.ts` (`260`)، `src/components/dashboard/PriorityAlertsStrip.tsx` (`259`)، `src/components/TravelModeModal.tsx` (`259`)، `src/components/dashboard/ScheduleAndTasksCard.tsx` (`258`)، `src/services/googleOfflineAccess.ts` (`256`)، `src/components/MedicationConsumptionChart.tsx` (`255`)، `src/engines/rhythm/timelineHelpers.ts` (`255`)، `src/utils/appHelpers/storage.ts` (`255`)، `server/socketHandler.ts` (`253`)، `src/components/dashboard/habitForm/useHabitDialDrag.ts` (`253`)، `src/hooks/useMedications.ts` (`253`)، `src/services/gemini/mapsClient.ts` (`253`)، `src/utils/settingsPatch/constants.ts` (`253`)، `server/security.ts` (`252`)، `src/app/useCloudSettingsWriter.ts` (`252`)، `src/components/PomodoroModal.tsx` (`251`).

---

## 2. تطابق الـ Bridge (React/TS ↔ Android Java ↔ Windows C# ↔ C++ Core)

### أ) عدم تطابق الأسماء والـ Payload (Mismatches)

1. **عدم تطابق حقل حالة التحديث في `dayrhythm:update-status` (`status` مقابل `state`):**
   - `MainActivity.java:1513` و`MainForm.cs:277` يرسلان `detail: { status, version, message }`.
   - `src/app/useUpdatesAndSignOut.ts:86-88` يقرأ `detail.state` (`detail.state === 'checking' || detail.state === 'downloading'`).
   - **الأثر:** مؤشر التحميل في الواجهة لا يتجاوب مع أحداث التحديث القادمة من Android أو Windows ويعتمد على مهلة 8 ثوانٍ ثابتة.

2. **نقص معرّفات الإكمال في `triggerNativeAlarmEx` (Android مقابل Windows):**
   - `src/app/presentAudioAlert.ts:131-155` يرسل إلى Windows (`native-alert`) كامل الحقول: `dayTaskId`, `taskId`, `taskListId`, `blockId`, `habitId`, `occurrenceKey`, `medicationId`, `medicationDoseTime24`.
   - في `src/app/presentAudioAlert.ts:108-121` (`triggerNativeAlarmEx` نحو `MainActivity.java:696`) تُحذف `dayTaskId`, `taskId`, `taskListId`, `blockId`، كما أن `ReminderAlarmReceiver.fusionJsonFrom` (`ReminderAlarmReceiver.java:67-88`) لا يحفظ سوى `habitId`, `soundFamily`, `occurrenceKey`, `muted`, `meetingUntilMs`, `sourceLabel`.
   - **الأثر:** إذا انطلق تنبيه من الويب عبر `triggerNativeAlarmEx` لمهمة Google Task أو Block تقويم وأكده المستخدم من إشعار Android، تفقد حلقة العودة في `useAndroidQuickActionsEffect.ts:80-83` بيانات `taskId`/`taskListId`/`blockId` (ينجو فقط `dayTaskId` إذا كان مضمّناً داخل `alarmId`).

3. **عدم تطابق حمولة `dayrhythm:alert-dismissed` بين Android و Windows:**
   - `ReminderAlarmReceiver.java:1466-1470` يرسل `{ remote: true, occurrenceKey, alertId, action }`.
   - `MainForm.cs:826` يرسل `{ occurrenceKey }` فقط (بدون `remote: true` وبدون `alertId`).
   - في `src/app/useAndroidQuickActionsEffect.ts:194-207`: عند غياب `detail.remote` يُستدعى `handleAcknowledgeAudioAlert(detail?.occurrenceKey ? ... : undefined)`؛ وإذا كان التنبيه بلا `occurrenceKey` (مثل تنبيه الشحن أو تنبيه اختباري)، تُمرر `undefined` وقد تغلق بطاقة أحدث عن طريق الخطأ.

4. **حمولة `native-alert` ناقصة لتنبيه الشحن في Windows:**
   - `src/app/useSmartChargeAlertEffect.ts:84-98` يرسل `native-alert` بحقول `id`, `category: 'charge'`, `isContinuous: true`, `durationSeconds: 60` بدون `occurrenceKey` أو `snoozeMinutes` أو `description`.

5. **ازدواجية بنية `capsule-state` في Windows WebView2:**
   - من الويب إلى `MainForm.cs:381` (`src/components/pip/useNativeWindowsCapsule.ts:67`): كائن مسطّح `{ type: 'capsule-state', emoji, title, ... }`.
   - من `DesktopCapsuleForm.cs:330` إلى `src/capsule/DesktopCapsule.tsx:145`: كائن مغلّف `{ type: 'capsule-state', state: _lastPayload }`.

6. **غياب إشعار إخفاء الكبسولة من Windows إلى الويب:**
   - الويب يرسل `{ type: 'show-native-capsule' }` إلى `MainForm.cs:401`، لكن إغلاق/إخفاء الكبسولة من قائمة السياق (`DesktopCapsuleForm.cs` `HideCapsuleByUser`) يحدّث قائمة الـ Tray فقط (`MainForm.cs:666`) ولا يرسل حدثاً إلى الويب.

7. **ازدواجية فحص التحديثات في `useUpdatesAndSignOut.ts`:**
   - `src/app/useUpdatesAndSignOut.ts:111-129` يستدعي `androidBridge.checkForUpdates()` أو `wv.postMessage('check-updates')` ثم يستدعي مباشرة `checkForGitHubReleaseUpdate({ force: true })` من JS، ما يضاعف طلبات GitHub API.

8. **عدم تماثل فك التشفير في نواة C++ (`core/`):**
   - `core/include/dayrhythm/core.h:51-56` و`core/src/spirc_codec.cpp` يوفران `dr_spirc_decode` و`dr_spirc_free_frame`، لكن `core/src/jni_bridge.cpp` و`native/windows-dotnet/NativeCore.cs` يربطان `dr_spirc_encode` و`dr_lamport_wins` فقط. فك التشفير يتم منفصلاً في `SpircWireCodec.java` و`src/services/spirc/codec.ts`.

### ب) الرسائل والدوال اليتيمة أو المكررة (Orphaned & Redundant)

| النوع | المعرّف / الرسالة | مصدر التعريف | الوضع الفعلي |
| :--- | :--- | :--- | :--- |
| **@JavascriptInterface يتيم** | `isNativeCoreLoaded()` | `MainActivity.java:748` | لا يوجد أي مستدعٍ في `src/` |
| **@JavascriptInterface مكرر** | `dismissActiveAlerts()` و `dismissAlarm()` | `MainActivity.java:867`, `MainActivity.java:874` | كلاهما يستدعي `ReminderAlarmReceiver.cancelAllActiveAlarms` نفسها |
| **@JavascriptInterface قديم (Legacy)** | `triggerNativeAlarm`, `updateCapsule`, `hapticTick` | `MainActivity.java:683, 936, 779` | بدائل قديمة ما زالت نشطة بجانب `triggerNativeAlarmEx`, `updateLiveStatus`, `triggerHaptic` |
| **Windows WebMessage يتيم** | `"install-update"` | `MainForm.cs:360` | لا يوجد أي مرسل له في `src/` (`TopBarUpdateBanner.tsx:28` يستخدم رابط `<a href>`) |
| **CustomEvent مستمع يتيم** | `dayrhythm:medication-confirmed` | `src/app/useAndroidQuickActionsEffect.ts:222,232` | لا يوجد أي مُرسِل له في TS أو Java أو C# (استُبدل بـ `dayrhythm:quick-med-confirm` و`dayrhythm:native-quick-actions`) |
| **CustomEvent مُرسِل يتيم** | `dayrhythm:cloud-api-updated` | `src/app/applyRemoteLists.ts:166` | لا يوجد أي مستمع له في المشروع |
| **CustomEvent مُرسِل يتيم** | `dayrhythm:gdrive-api-status` | `src/services/googleDriveStorage.ts:58,144,266` | لا يوجد أي مستمع له في المشروع |

*(ملاحظة تحقق: `"dayrhythm:chargeLoop"` في `DayRhythmSyncService.java:1067` هو اسم WakeLock Tag وليس CustomEvent).*

---

## 3. الكود الميت والتشابك (Dead Code & Circular Dependencies)

### أ) الملفات غير المرتبطة بمداخل الإنتاج (`Unreachable from Production Entrypoints`)
بفحص شجرة الاستيراد من `src/main.tsx` و`src/capsule/main.tsx` و`src/capsule/alertMain.tsx`:
1. `src/engines/rhythm/magnetFixtures.ts` (29 سطراً) — يُستخدم فقط في 15 ملف اختبار `.test.ts` وموجود داخل `src/engines/rhythm/`.
2. `src/hooks/medications/isDoseTaken.ts` (3 سطور) — يُستخدم فقط في `src/app/alertFix.test.ts` و`src/hooks/medications/doseMath.test.ts`.
3. `src/utils/emojiAccentColor.ts` (34 سطراً) — يُستخدم فقط في `src/engines/rhythm/sunAnchors.test.ts` ولا يُستورد في واجهة الإنتاج.

### ب) أبرز الـ Exports غير المستخدمة في كود الإنتاج (من أصل 317 export غير مستخدم إنتاجياً: 67 مستخدمة في الاختبارات فقط + 250 غير مستخدمة إطلاقاً)
- **دوال خدمات ومحركات غير مستخدمة إنتاجياً:**
  - `src/services/platform.ts:17` (`isDesktopDevice`)
  - `src/utils/appHelpers/storage.ts:138` (`hasActiveSignedInSession`)
  - `src/services/cloudState/hydrationAndSettings.ts:167,227` (`saveCloudUserSettings`, `flushAllCloudSettingsSaves`)
  - `src/utils/deviceHelpers.ts:92,96` (`clampBatteryLevel`, `clampChargeEtaMin` — مكررة يدوياً في `useBatteryTelemetryEffect.ts`)
  - `src/engines/trueClock.ts:12` (`setClockOffsetMs` — التصدير غير مستخدم خارج الملف)
  - `src/engines/weatherEngine.ts:29` (`computeHeatHydrationBonusMl`)
  - `src/services/errorTracking.ts:16` (`scrubSensitiveText`)
  - `src/services/gemini/eventEmoji.ts:37` (`requestGeminiText`)
  - `src/services/geminiSanitizer/callRecovery.ts:13` (`tryRecoverTool`)
  - `src/services/googleDriveStorage.ts:22` (`getOrFindAppDataFileId`)
  - `src/services/googleOAuthStorage.ts:85` (`readStoredOAuthRecord`)
  - `src/services/api/transport.ts:37` (`isStandaloneVirtualHost`)
  - `src/services/api/chatMessages.ts:94` (`getChatMessageTimestampMs`)
  - `src/app/googleWriteToken.ts:7` (`isRealGoogleEventId`)
  - `src/utils/settingsPatch/helpers.ts:41` (`canonicalKeyName`)
  - `src/utils/emojiRules.ts:6` (`normalizeAr`)
  - `src/components/dashboard/useDayTasks.ts:88` (`normalizeListName`)
  - `src/components/dashboard/CreateEventTimePicker.tsx:33,38` (`scrubTick`, `DurationStepper`)
  - `src/components/pip/types.ts:99` (`formatDigitalCountdown`)
  - `src/engines/rhythm/sleepSolver/solveSleepDay.ts:13,28` (`placeEarliest`, `fitLadder`)
  - `src/engines/rhythm/medicationCalendarFilter.ts:9` (`isLegacyMedicationCalendarEvent`)
  - `src/engines/rhythm/dayTaskTimeline.ts:30` (`parseDueTimeMin`)
  - `src/engines/prayer/astronomy.ts:63` (`getCairoUtcOffsetHours`)

### ج) الاعتماديات الدائرية (Circular Dependencies)

#### 1. دورات وقت التشغيل الفعلية (`Runtime Cycles` — تستبعد `import type`):
1. **دورة ثنائية (2 ملف):**
   `src/engines/prayer/astronomy.ts` ↔ `src/engines/prayer/locations.ts`
2. **دورة رباعية (4 ملفات):**
   `src/engines/rhythm/dawnGuard.ts` ↔ `src/engines/rhythm/freeWindows.ts` ↔ `src/engines/rhythm/sleepSolver/buildDayAnchors.ts` ↔ `src/engines/rhythm/seasonalSleep.ts`

#### 2. دورات تشمل استيراد الأنواع وإعادة التصدير (`Barrel / Type-level Cycles`):
1. `src/types/rhythm/settingsPatch.ts` ↔ `src/types/rhythm/plan.ts`
2. `src/engines/sunlightEngine.ts` ↔ `src/engines/sunlight/sunlightTimelineBlocks.ts`
3. `src/engines/rhythm/habitMagnet.ts` ↔ `src/engines/rhythm/habitSchedule.ts` ↔ `src/engines/rhythm/habitPriority.ts`
4. **عنقود تشابك ضخم (45 ملفاً)** ناتج عن استيراد ملفات الحزم الداخلية عبر الـ Barrels (`src/firebase.ts`, `src/services/cloudStateService.ts`, `src/services/geminiClient.ts`, `src/services/geminiSanitizer.ts`, `src/services/apiClient.ts`, `src/utils/appHelpers.ts`) بدلاً من الاستيراد المباشر من الوحدات الفرعية.

---

## 4. الديون التقنية (Technical Debt & Rule Violations)

1. **علامات الاختصارات المؤجلة (`TODO` / `FIXME` / `HACK` / `XXX` / `shortcut:` / `ponytail`):**
   - النتيجة النصية: **0** تعليقات صريحة بهذه الكلمات، أي أن الاختصارات التقنية الموجودة غير موثقة بصيغة `shortcut: <limit>, <when to upgrade>`.

2. **مخالفة TypeScript الصارم (`AGENTS.md #2` — `no any or blind as cast`):**
   - استخدام صريح لـ `any`: `src/components/gemini/useGeminiChatController.ts:53` (`handleConfirmProposal: (...args: any[]) => Promise<void>;`).
   - **46** تحويلاً أعمى بصيغة `as unknown as` في 23 ملفاً، أبرزها:
     - `src/app/useFirestoreListeners.ts` (8 مواضع في السطور 133, 153, 155, 171, 176, 224, 229, 256, 257 — فعلياً 9 مواضع)
     - `src/services/api/transport.ts` (7 مواضع: 108, 135, 171, 204, 219, 226, 232)
     - `src/app/useApplyRemoteAndLanSync.ts` (4 مواضع: 107, 109, 165, 166)
     - `src/app/useCloudSettingsWriter.ts` (4 مواضع: 182, 220, 221 ×2)
     - `src/app/applyRemote.ts` (3 مواضع: 76, 136, 142)
     - `src/firebase/core.ts` (3 مواضع: 80, 83, 84)
     - `src/app/useSpircAndAlarmsListener.ts` (52, 142) و`src/services/spirc/sqlite.ts` (11, 63).

3. **الكتابة التفاعلية في `localStorage` داخل `useEffect` (`AGENTS.md #5`):**
   - **16** عملية `localStorage.setItem` تقع داخل أو بجوار `useEffect` (بدلاً من حصرها في معالجات الإجراء الصريح)، أبرزها:
     - `src/app/useAutoBackupEffects.ts:84,88,92,96,100` (5 آثار جانبية تنفّذ `JSON.stringify` على كل تعديل لمصفوفات الأدوية/العادات/الذكريات/الإبداع)
     - `src/app/useClockAndNativeAuthEffects.ts:167,188`
     - `src/app/useCoreUiState.ts:35,61`
     - `src/components/dashboard/useDayTasks.ts:144,147`
     - `src/app/useThemeAndReactiveSync.ts:71`
     - `src/components/gemini/useGeminiAssistantController.ts:39`.

4. **تعطيل قواعد التبعية في Hooks (`eslint-disable-next-line react-hooks/exhaustive-deps`):**
   - **78** تعليق تعطيل في ملفات الـ Hooks (منها `useGpsLocationSync.ts` [6]، `useBatteryGuardHandlers.ts` [5]، `useAuthAndWorkspaceInit.ts` [4]، `useAlarmSchedulerEffect.ts` [1]، `useAndroidQuickActionsEffect.ts` [1]).

5. **ابتلاع الأخطاء بصمت (`Empty Catch Blocks`):**
   - **31** كتلة `catch` فارغة تماماً في الكود، أبرزها `native/windows-dotnet/BackgroundServices.cs` (16 موضعاً)، `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/CloudSignalClient.java` (4 مواضع)، `native/windows-dotnet/MainForm.cs` (3 مواضع)، و`DayRhythmSyncService.java` (موضعان على الأقل في إغلاق WebSocket).

6. **تكرار منطق وتعاريف الجسر (Bridge Boilerplate & DRY Debt):**
   - تكرار تعريف واجهات `Window & { DayRhythmNative?: ... }` و`window.chrome.webview` متفرقاً في أكثر من 20 ملف TS بدلاً من وحدة عقد موحدة (`Bridge Contract`).
   - تكرار منطق clamping البطارية في `src/app/useBatteryTelemetryEffect.ts:48-52,104-108` بدلاً من استدعاء `clampBatteryLevel` و`clampChargeEtaMin` الموجودين في `src/utils/deviceHelpers.ts:92-101`.

---

## 5. قائمة التنفيذ المرقمة حسب الأولوية (`P1` ← `P2` ← `P3`)

### `P1` — حرج (تصحيح أعطال تطابق الـ Bridge ومنع فقدان بيانات التنبيه/التحديث)

1. [x] **إصلاح عدم تطابق حقل `status` vs `state` في حدث `dayrhythm:update-status`**
   - الملفات: `src/app/useUpdatesAndSignOut.ts` (السطر 86-88)، `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/MainActivity.java` (1513)، `native/windows-dotnet/MainForm.cs` (277).
2. [x] **توحيد حمولة الإكمال عبر `triggerNativeAlarmEx` (`dayTaskId`, `taskId`, `taskListId`, `blockId`)**
   - الملفات: `src/app/presentAudioAlert.ts` (108-121)، `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/MainActivity.java` (696)، `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/ReminderAlarmReceiver.java` (67-88)، `src/app/useAndroidQuickActionsEffect.ts` (80-83).
3. [x] **توحيد حمولة `dayrhythm:alert-dismissed` وإضافة `occurrenceKey`/`snoozeMinutes` لتنبيه الشحن في Windows**
   - الملفات: `native/windows-dotnet/MainForm.cs` (826)، `src/app/useAndroidQuickActionsEffect.ts` (192-208)، `src/app/useSmartChargeAlertEffect.ts` (84-98)، `native/windows-dotnet/SecondaryScreenAlertForm.cs`.
4. [x] **كسر الاعتماديتين الدائريتين في وقت التشغيل (Runtime Circular Dependencies)**
   - الملفات: `src/engines/prayer/astronomy.ts` ↔ `src/engines/prayer/locations.ts`؛ و`src/engines/rhythm/dawnGuard.ts` ↔ `src/engines/rhythm/freeWindows.ts` ↔ `src/engines/rhythm/sleepSolver/buildDayAnchors.ts` ↔ `src/engines/rhythm/seasonalSleep.ts`.

### `P2` — متوسط (فك تضخم الملفات الحرجة، إزالة الكود اليتيم، وإصلاح قواعد `AGENTS.md`)

5. [x] **تفكيك الملفات الأصلية الضخمة (`> 500` سطر) في Android و Windows والخادم**
   - الملفات: ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/DayRhythmSyncService.java`~~ (تم التقسيم إلى `SpircSyncClient.java` و`SpircFrameDispatcher.java` و`SpircOutboundFrames.java` و`NetworkRecoveryWatcher.java` و`LiveStatusNotificationBuilder.java` و`LiveAlertCapsule.java` و`LiveStatusText.java` و`LiveState.java` و`ScheduleAdvancer.java` و`LiveCountdownTicker.java` و`BatteryChargeMonitor.java` و`ChargeTelemetryBroadcaster.java` و`SyncServiceIntents.java`)، ~~`server/geminiRoutes.ts`~~ (تم التقسيم إلى `server/routes/gemini*.ts` و`gmailDigestRoutes.ts`)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/ReminderAlarmReceiver.java`~~ (تم التقسيم إلى `ExactAlarmScheduler.java` و`StaleAlarmCleaner.java` و`AlarmAudioEngine.java` و`AlarmAudioFocus.java` و`AlarmSoundCatalog.java` و`AlarmNotifier.java` و`ActiveAlertCloser.java` و`AlarmScreen.java` و`AlarmFirePipeline.java` و`QuickActionProcessor.java`)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/MainActivity.java`~~ (تم التقسيم إلى `DayRhythmJsBridge.java` و`AndroidPermissionsHelper.java` و`VoiceAndWidgetHandler.java` و`BridgeAlarmCalls.java` و`HapticPlayer.java` و`PermissionStatusJson.java` و`UpdateBannerController.java` و`BatteryTelemetry.java` و`SpaAssetLoader.java` و`AppWebViewClient.java` و`AppWebChromeClient.java`)، ~~`native/windows-dotnet/MainForm.cs`~~ (تم التقسيم إلى `WebViewBridgeRouter.cs` و`TrayAndMenuController.cs` و`UpdateCoordinator.cs` و`SecondaryAlertCoordinator.cs`)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/CloudSignalClient.java`~~ (تم التقسيم إلى `FirebaseRestAuth.java` و`FirestoreSignalTransport.java` و`RemoteDismissWatcher.java` و`RemoteSignalPoller.java`)، ~~`native/windows-dotnet/BackgroundServices.cs`~~ (تم التقسيم إلى `SpircWebSocketService.cs` و`GitHubOtaUpdater.cs` و`OtaReleaseStore.cs` و`BackgroundServices.Lifecycle.cs`)، ~~`server/calendarRoutes.ts`~~ (تم التقسيم إلى `server/routes/tasksRoutes.ts` و`server/routes/workspaceShared.ts`).
6. [x] **توحيد عقد الـ Bridge وإزالة الرسائل والدوال اليتيمة**
   - إزالة/استخدام `isNativeCoreLoaded()` في `MainActivity.java:748`، دمج `dismissActiveAlerts`/`dismissAlarm` في `MainActivity.java:867,874`، ربط أو حذف `"install-update"` في `MainForm.cs:360` و`src/components/TopBarUpdateBanner.tsx`، إزالة المستمع اليتيم `dayrhythm:medication-confirmed` في `src/app/useAndroidQuickActionsEffect.ts:222,232`، ومعالجة أو حذف `dayrhythm:cloud-api-updated` (`src/app/applyRemoteLists.ts:166`) و`dayrhythm:gdrive-api-status` (`src/services/googleDriveStorage.ts:58,144,266`).
7. [x] **إلغاء ازدواجية فحص التحديثات في Web + Native ومزامنة إغلاق كبسولة Windows**
   - الملفات: `src/app/useUpdatesAndSignOut.ts` (111-129)، `native/windows-dotnet/MainForm.cs` (666)، `native/windows-dotnet/DesktopCapsuleForm.cs`، `src/components/pip/useNativeWindowsCapsule.ts`، `src/capsule/DesktopCapsule.tsx`.
8. [x] **فك تشابك عنقود الـ 45 ملفاً عبر استبدال استيرادات الـ Barrel باستيراد مباشر**
   - الملفات: `src/firebase.ts`، `src/services/cloudStateService.ts`، `src/services/geminiClient.ts`، `src/services/geminiSanitizer.ts`، `src/services/apiClient.ts`، `src/utils/appHelpers.ts` ومستهلكوها في `src/app/` و`src/services/`.
9. [x] **نقل الكتابة التفاعلية في `localStorage` من `useEffect` إلى معالجات الإجراء الصريح**
   - الملفات: `src/app/useAutoBackupEffects.ts` (82-101)، `src/app/useClockAndNativeAuthEffects.ts` (167, 188)، `src/app/useCoreUiState.ts` (35, 61)، `src/components/dashboard/useDayTasks.ts` (144, 147)، `src/app/useThemeAndReactiveSync.ts` (71).
10. [x] **إزالة `any` وتقليص تحويلات `as unknown as` إلى حراس أنواع (Type Guards) عند حدود الشبكة/Firebase**
    - الملفات: `src/components/gemini/useGeminiChatController.ts` (53)، `src/app/useFirestoreListeners.ts`، `src/services/api/transport.ts`، `src/app/useApplyRemoteAndLanSync.ts`، `src/app/useCloudSettingsWriter.ts`، `src/app/applyRemote.ts`، `src/firebase/core.ts`.

### `P3` — تحسين (نظافة التصدير، تقسيم ملفات `250–490` سطر، وتوحيد نواة C++)

11. [x] **تقسيم بقية الملفات المتجاوزة أو المقاربة للحد (`300–487` سطر)** (منجز بالكامل: تم تقسيم الملفات السبعة كلها — TS/Worker في الجزء 1/2 وملفات Native الثلاثة في الجزء 2/2)
    - الملفات: ~~`native/windows-dotnet/DesktopCapsuleForm.cs`~~ (تم)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/AlarmActivity.java`~~ (تم)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/GitHubUpdater.java`~~ (تم)، ~~`broker/cloudflare-worker/src/cluster_do.ts`~~ (تم)، ~~`src/app/useCalendarTaskExecutors.ts`~~ (تم)، ~~`src/components/FloatingPiPCapsule.tsx`~~ (تم)، ~~`src/components/dashboard/CreateEventTimePicker.tsx`~~ (تم).
12. [x] **توحيد واجهة `Window` للجسر في ملف واحد وتقليص `eslint-disable` و`empty catch`** (TS unified in `src/services/nativeBridgeTypes.ts` + battery clamping deduplicated; the 16 `catch { }` blocks from `BackgroundServices.cs` and the 5 literal `catch { }` blocks from `MainForm.cs` now log via `Debug.WriteLine`; all 12 empty catches from `CloudSignalClient.java` (audit counted 4) now log via `Log.w`. Files outside this item's list, e.g. `DayRhythmSyncService.java`, were not touched)
    - الملفات: `src/services/platform.ts`، `src/utils/deviceHelpers.ts`، `src/app/useBatteryTelemetryEffect.ts` (استخدام `clampBatteryLevel` / `clampChargeEtaMin`)، ~~`native/windows-dotnet/BackgroundServices.cs`~~ (تم)، ~~`native/android-webkit/app/src/main/java/app/dayrhythm/mobile/CloudSignalClient.java`~~ (تم).
13. [x] **تنظيف الملفات الاختبارية من شجرة الإنتاج وتقليص الـ Exports غير المستخدمة**
    - الملفات: نقل أو وسم `src/engines/rhythm/magnetFixtures.ts`، `src/hooks/medications/isDoseTaken.ts`، `src/utils/emojiAccentColor.ts`؛ وإزالة `export` من الثوابت والدوال الداخلية غير المستوردة خارج ملفاتها (مثل `isDesktopDevice` في `src/services/platform.ts`، `hasActiveSignedInSession` في `src/utils/appHelpers/storage.ts`، `flushAllCloudSettingsSaves` في `src/services/cloudState/hydrationAndSettings.ts`).
14. **تقييم ربط `dr_spirc_decode` من نواة C++ أو إزالته لتقليص التكرار**
    - الملفات: `core/include/dayrhythm/core.h`، `core/src/spirc_codec.cpp`، `core/src/jni_bridge.cpp`، `native/windows-dotnet/NativeCore.cs`، `native/android-webkit/app/src/main/java/app/dayrhythm/mobile/SpircWireCodec.java`، `src/services/spirc/codec.ts`.
