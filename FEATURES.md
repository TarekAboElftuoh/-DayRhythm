# DayRhythm — خريطة المعمارية والخصائص (`FEATURES.md`)

مرجع معماري موجز ومُحدّث لمشروع **DayRhythm** (تطبيق الويب **React 19.0.1** / **TypeScript 7** مع فحص **TypeScript 6** / **Vite 8.4.3** / **Tailwind CSS 4** + غلاف **Android Java WebView** + غلاف **Windows C# .NET 10 WebView2** + خادم **Express 5** ووسيط **Cloudflare Worker** اختياري).

> تصميم الواجهة والـ tokens موثّق في [`DESIGN.md`](DESIGN.md)، وملخص التشغيل والمزايا في [`README.md`](README.md).

---

## 1. حزمة التقنيات الفعلية (`package.json`)

| الطبقة | التقنية / الإصدار |
| :--- | :--- |
| الواجهة الأساسية | React `19.0.1` (`react-dom`), TypeScript (`typescript7` `^7.0.2` / `typescript6` `^6.0.2`), Tailwind CSS `^4.3.3`, Framer Motion `^15.0.2`, `lucide-react` |
| أدوات البناء والاختبار | Vite `^8.4.3`, `vite-plugin-pwa` `^2.0.0`, Vitest `^5.1.1`, Playwright `^1.66.0`, pnpm `10.33.2` |
| غلاف Android | Java، WebView النظام، SQLite، `AlarmManager` (`native/android-webkit/`) |
| غلاف Windows | C# على .NET 10، WebView2 (`native/windows-dotnet/`) |
| الخدمات السحابية (اختيارية) | Firebase `^13.5.1` (Auth & Firestore)، Google Drive (نسخ احتياطي)، Google Calendar (`@googleapis/calendar`)، Gemini (`@google/genai` `^3.6.0`)، Express `^5.3.0` (`server/`) |
| وسيط المزامنة (اختياري) | Cloudflare Worker Durable Object (`broker/cloudflare-worker/`) — يحتاج نشراً مستقلاً، والتطبيق يعمل بدونه |

---

## 2. المخطط المعماري للنظام

```mermaid
flowchart TB
    AND["<b>Android</b><br/>Java, WebView, SQLite, AlarmManager"]
    WIN["<b>Windows</b><br/>C# .NET 10, WebView2"]
    CORE["<b>Shared Core</b><br/>React 19 + TypeScript UI<br/>prayer, sleep, timeline, hydration, sunlight"]
    LOCAL[("<b>On-Device First</b><br/>localStorage / SQLite (Android)")]
    COPIES["<b>Optional Sync & Backup</b><br/>JSON file / Google Drive<br/>Firestore / Spirc WS (Cloudflare Worker)"]

    AND <-->|"JS Bridge (@JavascriptInterface / CustomEvent)"| CORE
    WIN <-->|"JS Bridge (postMessage / ExecuteScriptAsync)"| CORE
    CORE <--> LOCAL
    LOCAL <-.-> COPIES

    classDef core fill:#0B6E58,stroke:#7FFFD4,color:#FFFFFF
    classDef shell fill:#051414,stroke:#7FFFD4,color:#FFFFFF
    classDef data fill:#F7FAFB,stroke:#0B6E58,color:#181A1F
    class CORE core
    class AND,WIN shell
    class LOCAL,COPIES data
```

---

## 3. خريطة الميزات المُشحّنة (المُتحقَّق منها في `README.md`)

| الميزة | ما تقدّمه فعلياً | الطبقات / المسارات الرئيسية |
| :--- | :--- | :--- |
| **1. المظهر والهوية** | إضاءة **Living Horizon** (الفجر، النهار، الغسق، الليل) مع إضاءة محيطية ناعمة على الزجاج دون WebGL أو `backdrop-filter`. ثيما **AMOLED** (أسود حقيقي) و**Sun** (نهاري) مع تبديل تلقائي حسب ضوء النهار. واجهة عربية RTL، ساعة 12 ساعة، خطوات 5 دقائق، أرقام غربية داخل `<bdi>`. انتقالات ناعمة ودعم `prefers-reduced-motion` واختيار شعار التطبيق. | `src/styles/`, `src/app/themeSwitch.ts`, `src/components/LogoPickerModal.tsx`, `src/components/TopBar.tsx` |
| **2. الصلاة والنوم والشمس** | حساب مواقيت الصلاة محلياً من الموقع وموضع الشمس، مع حماية `adhanMinutes` و`prayerDurations`. **Active Sanctuary** ووضع **الاجتماع** الموقّت (اهتزاز أو صامت). حلّال النوم لليالي القصيرة والطويلة والقيلولة والاستيقاظ قبل الفجر. دعم **الصيام** (أيام الأسبوع، رمضان، الأيام البيض، السحور، تنبيه عرفة وعاشوراء). جلسات التعرض للشمس حسب نوع البشرة. **وضع السفر** و**اليوم الهادئ** (منخفض الطاقة). | `src/engines/prayerEngine.ts`, `src/engines/rhythm/sleepSolver/`, `src/engines/sunlightEngine.ts`, `src/app/silencePolicy.ts`, `src/components/TravelModeModal.tsx`, `src/components/MeetingModeButton.tsx`, `native/android-webkit/.../SilencePolicy.java` |
| **3. الخط الزمني والجدولة** | عرض اليوم والغد على شبكة زمنية واحدة (صلوات، نوم، أحداث، مهام، عادات، جرعات). سحب وتحريك باللمس أو لوحة المفاتيح وتحرير كل كتلة في ورقتها. النقر على فراغ لإضافة مهمة أو حدث أو عادة. **Cascade Replan** مع معاينة وتراجع بضغطة واحدة وإمكانية ترحيل الفائض للغد. إزاحة العناصر المرنة، وتصفية أوقات النظام، ودرج للعناصر غير المجدولة. قراءة وإضافة وتعديل وحذف أحداث **Google Calendar**. | `src/engines/lifeRhythmEngine.ts`, `src/engines/scheduleEngine.ts`, `src/components/DayTimelineView.tsx`, `src/components/timeline/TimeGrid.tsx`, `src/services/googleCalendarAuth.ts`, `server/calendarRoutes.ts` |
| **4. المهام والقوائم** | قوائم مخصصة بجانب القائمة العامة الدائمة. ملاحظات، مهام فرعية، أولوية، مواعيد نهائية ومدد، أو ربط بصلاة. تكرار أسبوعي أو شهري أو بفاصل (من التاريخ أو من الإنجاز). عناصر تحكم بالمسح للوقت والمدة، وتأجيل سريع للغد أو يوم آخر. فرز وتصفية. بطاقة صباحية لفرز ما تبقّى من أمس. **شريط السعة اليومية (`DayCapacityBar`)** لمقارنة وقت المهام المخطّط بالوقت الحر قبل النوم. عند تعديل المهمة على جهازين، يفوز التعديل الأحدث. | `src/components/dashboard/TasksTabPanel.tsx`, `src/components/tasks/TaskComposer.tsx`, `src/components/tasks/ScrubTracks.tsx`, `src/app/useCalendarFetcher.ts` |
| **5. العادات والمياه والأدوية** | عادات يومية أو أسبوعية أو نصف شهرية أو كل عدة أيام، بقرص شعاعي للوقت أو ربط بالصلاة/الاستيقاظ. تخطّي عادة اليوم أو إيقاف جميع العادات بسبب وتاريخ انتهاء. بطاقة منفصلة للهوايات والأنشطة الإبداعية. أهداف **المياه** حسب الطول والوزن مع توزيع حول الصلوات والصيام وزيادة في الأيام الحارة. جرعات **الأدوية** مع شريط التزام 14 يوماً، وتوقع نفاد المخزون، وتنبيه انخفاض المخزون. | `src/engines/rhythm/resolveHabits.ts`, `src/engines/hydration/`, `src/engines/weatherEngine.ts`, `src/hooks/useMedications.ts`, `src/components/dashboard/HabitsSection.tsx`, `src/components/dashboard/HydrationCard.tsx`, `src/components/dashboard/MedicationsCard.tsx`, `src/components/dashboard/LowStockAlertBanner.tsx` |
| **6. التركيز والتنبيهات والتراجع** | **مؤقت التركيز** مع استراحات، وإمكانية ربطه بمهمة أو عادة من خطة اليوم. يحذّر قبل التداخل مع التزام آخر، ويسأل عمّا يُحتسب عند الابتعاد. صوت منفصل لكل نوع تنبيه مع إعدادات التكرار والغفوة والمعاينة. التراجع عن التعديلات الأخيرة بما في ذلك الهزّ للتراجع على الهاتف. | `src/app/pomodoroTickStore.ts`, `src/components/PomodoroModal.tsx`, `src/engines/audioEngine.ts`, `src/app/alertQueue.ts`, `src/app/alarmOccurrenceGuard.ts` |
| **7. المساعد الذكي Gemini (اختياري)** | محادثة نصية أو صوتية عن يومك أو أي موضوع آخر. يقترح تعديلات على المهام والعادات والأدوية والتقويم والإعدادات مع تأكيد المستخدم قبل التطبيق. بحث ويب وبحث عن أماكن قريبة. ذاكرة محفوظة يمكن مراجعتها وتعديلها وحذفها. | `src/components/GeminiAssistantView.tsx`, `src/services/geminiClient.ts`, `src/services/geminiSanitizer/`, `src/firebase/memoriesRepo.ts`, `server/geminiRoutes.ts` |
| **8. المزامنة والنسخ الاحتياطي** | حفظ محلي أولاً والعمل دون اتصال. تسجيل دخول اختياري للمزامنة عبر Firestore (التعديل الأحدث يفوز، والمحذوف يبقى محذوفاً). نسخ احتياطي تلقائي إلى مجلد التطبيق في Google Drive، أو تصدير واستيراد ملف JSON بخياري **الدمج** أو **الاستبدال** مع حفظ نسخة أمان محلية قبل الاستعادة. | `src/services/cloudStateService.ts`, `src/services/spircClient.ts`, `src/services/googleDriveStorage.ts`, `src/hooks/useBackupActions.ts`, `broker/cloudflare-worker/` |
| **9. مزايا Android** | منبّهات دقيقة تعود بعد إعادة التشغيل حتى قبل فتح القفل. شاشة تنبيه كاملة فوق القفل مع قلب للغفوة وتعتيم في الغرفة المظلمة. ردود صوتية اختيارية على المنبه الرنّان (تم / غفوة / تجاهل؛ الأدوية بالأزرار فقط). اتباع **Alert Slider** واهتزاز منفصل لكل نوع تنبيه. إشعار حيّ للعد التنازلي، **5 ويدجت**، **3 مربعات إعدادات سريعة**، اختصارات التطبيق، ولوحة سريعة عائمة. مشاركة أو تحديد نص من تطبيق آخر لالتقاطه كمهمة. **تنبيه حد الشحن** (90% افتراضياً) يعمل والتطبيق مغلق. **Screen Shield** قبل النوم (بعض التأثيرات تتطلب إذن ADB لمرة واحدة). دعم Predictive Back وقائمة صلاحيات لضمان دقة المنبهات. | `native/android-webkit/.../MainActivity.java`, `DayRhythmSyncService.java`, `ReminderAlarmReceiver.java`, `AlarmActivity.java`, `LocalSqliteStore.java`, `BootReceiver.java`, `GeminiWidgetProvider.java`, `src/app/useSmartChargeAlertEffect.ts` |
| **10. مزايا Windows** | تطبيق في شريط النظام مع خيار التشغيل التلقائي مع Windows. **كبسولة سطح المكتب** بوضعين (أفقي أو عمودي)، 3 أحجام، تتذكر شاشتها، وتعرض بطارية الهاتف وتتيح تأكيد الماء والجرعات، وتختفي أثناء وضع العرض التقديمي. تنبيهات كبطاقة في الزاوية أو ملء الشاشة على الشاشة الثانية. **Screen Shield** بدرجات تدفئة وتعتيم وتدرج رمادي. | `native/windows-dotnet/MainForm.cs`, `DesktopCapsuleForm.cs`, `SecondaryScreenAlertForm.cs`, `BackgroundServices.cs`, `src/capsule/DesktopCapsule.tsx`, `src/capsule/SecondaryScreenAlert.tsx` |
| **11. الإعدادات والتحديثات** | أقسام مشتركة لليوم والصلاة والنوم والجسم والتنبيهات والموقع وGemini والحساب. صفحات جهاز منفصلة: عتاد وصلاحيات الهاتف على Android، وخيارات الكبسولة والنظام على Windows. تحديثات داخل التطبيق من GitHub Releases بالتحقق من بيان موقّع (signed manifest). | `src/services/androidPermissions.ts`, `src/services/updateCheckService.ts`, `src/components/TopBarUpdateBanner.tsx`, `native/android-webkit/.../GitHubUpdater.java`, `native/windows-dotnet/AppConfig.cs` |

---

## 4. ملاحظات الدقة والمطابقة

- لا يشمل التطبيق حالياً كخصائص مُشحّنة: تكامل Gmail، أو عميل Google Tasks، أو تشفير النسخ الاحتياطي، أو شريط التقاط سريع مستقل، أو اختصارات Windows العالمية، أو تسجيل بصمة الصوت المتقاعد.
- يُحافظ دائماً على قيود `adhanMinutes` و`prayerDurations`، وساعة `trueNowMs()` (`src/engines/trueClock.ts`)، وقاعدة عدم الكتابة إلى `localStorage` إلا عند إجراء صريح أو مزامنة.
- روابط المستودع الرسمية: [`TarekAboElftuoh/DayRhythm`](https://github.com/TarekAboElftuoh/DayRhythm).
