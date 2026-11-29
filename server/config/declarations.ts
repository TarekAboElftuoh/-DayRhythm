import { FunctionDeclaration, Type } from '@google/genai';

export const proposeCalendarActionsDeclaration: FunctionDeclaration = {
  name: 'propose_calendar_actions',
  description:
    'اقتراح إنشاء أو تعديل أو حذف أو ترحيل أحداث في Google Calendar API بناءً على أوامر المستخدم في شات Gemini.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر (بنظام 12 ساعة ص/م) للتغييرات المقترحة على Google Calendar.',
      },
      actions: {
        type: Type.ARRAY,
        description: 'قائمة العمليات المقترحة للتنفيذ عبر Google Calendar API.',
        items: {
          type: Type.OBJECT,
          properties: {
            operation: {
              type: Type.STRING,
              description: 'نوع العملية: create أو update أو delete أو shift',
            },
            eventId: {
              type: Type.STRING,
              description: 'معرف الحدث الفعلي في Google Calendar عند التعديل أو الحذف أو الترحيل.',
            },
            calendarId: {
              type: Type.STRING,
              description: 'معرف التقويم المستهدف (افتراضياً primary).',
            },
            title: {
              type: Type.STRING,
              description:
                'عنوان الحدث (يفضل أن يبدأ بزوج إيموجي مثل 💼 🔥 أو 🩺 💊 أو 🧳 ✈️).',
            },
            dateIso: {
              type: Type.STRING,
              description: 'تاريخ الحدث بصيغة YYYY-MM-DD (توقيت القاهرة).',
            },
            startTime24: {
              type: Type.STRING,
              description: 'حقل تقني داخلي للوقت بصيغة HH:MM (تحويل وقت المستخدم ص/م بدقة لتخزين الحدث في Google Calendar).',
            },
            startInMinutes: {
              type: Type.NUMBER,
              description:
                'للتنبيهات النسبية فقط («بعد 5 دقايق»): عدد الدقايق من دلوقتي، والتطبيق بيحسب الوقت. لما تستخدمه متبعتش dateIso ولا startTime24.',
            },
            durationMinutes: {
              type: Type.NUMBER,
              description: 'المدة بالدقائق (مثال: 30 أو 60).',
            },
            description: {
              type: Type.STRING,
              description: 'وصف مختصر للحدث في Google Calendar.',
            },
            recurrenceRule: {
              type: Type.STRING,
              description: 'قاعدة التكرار الاختيارية: DAILY لتكرار يومي أو WEEKLY لتكرار أسبوعي.',
            },
            byDays: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'أيام التكرار الأسبوعي عند recurrenceRule="WEEKLY": SU, MO, TU, WE, TH, FR, SA (مثال: أيام الجيم ["SU","TU","TH"]).',
            },
            applyToAllDays: {
              type: Type.BOOLEAN,
              description:
                'عيّنها true إذا طلب المستخدم تعديل أو حذف أو تطبيق هذا التغيير على كل الأيام القادمة للسلسلة المتكررة (وليس لهذا اليوم فقط).',
            },
          },
          required: ['operation', 'title'],
        },
      },
    },
    required: ['summaryAr', 'actions'],
  },
};

export const proposeTaskActionsDeclaration: FunctionDeclaration = {
  name: 'propose_task_actions',
  description:
    'اقتراح إنشاء أو تعديل أو إتمام أو إعادة فتح أو حذف مهام في Google Tasks API بناءً على أوامر المستخدم في شات Gemini.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر للتغييرات المقترحة على مهام Google Tasks.',
      },
      taskActions: {
        type: Type.ARRAY,
        description: 'قائمة عمليات المهام المقترحة للتنفيذ عبر Google Tasks API.',
        items: {
          type: Type.OBJECT,
          properties: {
            operation: {
              type: Type.STRING,
              description: 'نوع العملية: create أو update أو complete أو reopen أو delete',
            },
            taskId: {
              type: Type.STRING,
              description: 'معرف المهمة الفعلي في Google Tasks عند التعديل أو الإتمام أو الحذف.',
            },
            taskListId: {
              type: Type.STRING,
              description: 'معرف قائمة المهام في Google Tasks (افتراضياً @default).',
            },
            title: {
              type: Type.STRING,
              description: 'عنوان المهمة.',
            },
            notes: {
              type: Type.STRING,
              description: 'ملاحظات إضافية للمهمة.',
            },
            dueDateIso: {
              type: Type.STRING,
              description: 'تاريخ الاستحقاق بصيغة YYYY-MM-DD (اختياري).',
            },
          },
          required: ['operation', 'title'],
        },
      },
    },
    required: ['summaryAr', 'taskActions'],
  },
};

export const proposeMedicationActionsDeclaration: FunctionDeclaration = {
  name: 'propose_medication_actions',
  description:
    'اقتراح إضافة أو تعديل أو حذف أو تسجيل تناول أي علاج أو فيتامين أو مكمل غذائي (يدعم جرعة أو أكثر يومياً وأياماً محددة من الأسبوع مثل أيام الجيم).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر لتعديل قائمة العلاجات والمكملات.',
      },
      medicationActions: {
        type: Type.ARRAY,
        description: 'قائمة تعديلات العلاجات والمكملات.',
        items: {
          type: Type.OBJECT,
          properties: {
            operation: {
              type: Type.STRING,
              description: 'نوع العملية: add أو update أو remove أو mark_taken',
            },
            medicationId: {
              type: Type.STRING,
              description: 'معرف العلاج الحالي عند التعديل أو الحذف أو التسجيل.',
            },
            name: {
              type: Type.STRING,
              description: 'اسم العلاج أو المكمل (مثال: فيتامين د، ماغنيسيوم، أوميجا 3، حديد، أو أي دواء يذكره المستخدم).',
            },
            time24: {
              type: Type.STRING,
              description: 'حقل تقني داخلي لميعاد الجرعة الرئيسية بصيغة HH:MM (تحويل وقت المستخدم ص/م بدقة).',
            },
            times24: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'قائمة جميع مواعيد الجرعات في اليوم بصيغة HH:MM إذا كان المكمل يُؤخذ أكثر من مرة يومياً (مثال: ["08:00","20:00"]).',
            },
            daysOfWeek: {
              type: Type.ARRAY,
              items: { type: Type.NUMBER },
              description:
                'أيام الأسبوع المحددة للتناول (0=الأحد .. 6=السبت، مثلاً أيام الجيم فقط). اتركها فارغة [] إذا كان يومياً كل أيام الأسبوع.',
            },
            doseNote: {
              type: Type.STRING,
              description: 'ملاحظة قصيرة للجرعة أو التوقيت العلمي (مثال: بعد التمرين مع الماء أو مع وجبة الغداء).',
            },
            courseEndDate: {
              type: Type.STRING,
              description: 'تاريخ انتهاء كورس العلاج الاختياري بصيغة YYYY-MM-DD (مثال: بعد 14 يوماً أو شهر).',
            },
            remainingDoses: {
              type: Type.NUMBER,
              description: 'عدد الجرعات أو الحبات المتبقية في العبوة (0 إلى 500، أو -1 إذا غير محدد) للتنبيه قبل النفاد.',
            },
            totalDoses: {
              type: Type.NUMBER,
              description: 'إجمالي الجرعات الأصلية في العبوة/الكورس (0 إلى 500، اختياري).',
            },
            refillAlertDays: {
              type: Type.NUMBER,
              description: 'عدد الأيام قبل انتهاء العبوة لإطلاق تنبيه شراء جرعات جديدة (من 1 إلى 14، الافتراضي 3 أيام أو يومين).',
            },
          },
          required: ['operation', 'name'],
        },
      },
    },
    required: ['summaryAr', 'medicationActions'],
  },
};

export const proposeCreativeActionsDeclaration: FunctionDeclaration = {
  name: 'propose_creative_actions',
  description:
    'اقتراح إضافة أو تعديل أو حذف أو تسجيل جلسة نشاط إبداعي أو هواية أو مشروع شخصي (يومي أو أسبوعي أو شهري، مؤقت أو مستمر) ليظهر تتبعه ويُدمج تلقائياً في الأوقات الفارغة والتقويم.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر للتعديل المقترح على الأنشطة الإبداعية.',
      },
      creativeActions: {
        type: Type.ARRAY,
        description: 'قائمة عمليات الأنشطة الإبداعية.',
        items: {
          type: Type.OBJECT,
          properties: {
            operation: {
              type: Type.STRING,
              description: 'نوع العملية: add أو update أو remove أو log_session',
            },
            activityId: {
              type: Type.STRING,
              description: 'معرف النشاط عند التعديل أو الحذف أو تسجيل جلسة.',
            },
            name: {
              type: Type.STRING,
              description: 'اسم الهواية أو المشروع الشخصي (مثال: القراءة، برمجة مشروع جانبي، تصميم، كتابة).',
            },
            emoji: {
              type: Type.STRING,
              description: 'إيموجي مميز للنشاط (مثال: 📚 أو 💻 أو 🎨 أو ✍️).',
            },
            cadence: {
              type: Type.STRING,
              description: 'دورية التتبع: daily (يومي) أو weekly (أسبوعي) أو monthly (شهري). الافتراضي weekly.',
            },
            goalCount: {
              type: Type.NUMBER,
              description: 'عدد الجلسات المستهدف خلال الدورة (1 إلى 31، مثال: 1 ليومي أو 3 لأسبوعي أو 8 لشهري).',
            },
            weeklyGoalSessions: {
              type: Type.NUMBER,
              description: 'الهدف الأسبوعي لعدد الجلسات (من 1 إلى 14، اختياري للتوافق).',
            },
            sessionMinutes: {
              type: Type.NUMBER,
              description: 'مدة الجلسة الواحدة بالدقائق (من 15 إلى 240، مثال: 30 أو 45).',
            },
            scheduledTime24: {
              type: Type.STRING,
              description: 'وقت اختياري مقترح في الفراغ بصيغة HH:MM.',
            },
            expiresOnDate: {
              type: Type.STRING,
              description: 'تاريخ انتهاء تلقائي للأنشطة/المشاريع المؤقتة بصيغة YYYY-MM-DD (اختياري).',
            },
          },
          required: ['operation', 'name'],
        },
      },
    },
    required: ['summaryAr', 'creativeActions'],
  },
};

export const proposeProfileUpdatesDeclaration: FunctionDeclaration = {
  name: 'propose_profile_updates',
  description:
    'تحديث «الدستور الشخصي» الدائم للمستخدم في Firestore (الوزن، الطول، حجم الكوب، أيام الصيام، السحور، النوم، الشغل، الموقع، وضع اليوم الهادئ/الطاقة المنخفضة، تعديل صمت الصلاة لمرة واحدة، وتكرار رنين التنبيهات لكل تصنيف).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر للتحديث المقترح على الدستور الشخصي.',
      },
      weightKg: { type: Type.NUMBER, description: 'الوزن بالكيلوجرام (30 إلى 250 — أي رقم مرن).' },
      heightCm: { type: Type.NUMBER, description: 'الطول بالسنتيمتر (100 إلى 240).' },
      cupSizeMl: { type: Type.NUMBER, description: 'حجم الكوب أو الزجاجة بالملليلتر (50 إلى 2000 — أي رقم يطلبه المستخدم).' },
      fastingDays: {
        type: Type.ARRAY,
        items: { type: Type.NUMBER },
        description: 'أيام الصيام الأسبوعية (0=الأحد، 1=الإثنين، 2=الثلاثاء، 3=الأربعاء، 4=الخميس، 5=الجمعة، 6=السبت).',
      },
      suhoorLeadMinutes: {
        type: Type.NUMBER,
        description: 'عدد الدقائق قبل أذان الفجر للسحور (10 إلى 180 — أي رقم يطلبه المستخدم مثل 40 أو 50 أو 65).',
      },
      sleepTargetMinutes: {
        type: Type.NUMBER,
        description: 'هدف ساعات النوم بالدقائق (180 إلى 720 — مثال: 450 = 7.5 ساعات).',
      },
      sleepStrategy: {
        type: Type.STRING,
        description: 'استراتيجية النوم: night_only_strict (الافتراضي: نوم ليلي فقط) أو anchor_early_bed أو biphasic_qailulah.',
      },
      sleepDebtMinutes: {
        type: Type.NUMBER,
        description: 'رصيد النوم الناقص المتراكم بالدقائق (0 إلى 480) لتقديم موعد نوم الليلة تلقائياً بسلاسة (15–45 د/ليلة).',
      },
      adhanLeadMinutes: {
        type: Type.NUMBER,
        description: 'عدد الدقائق للتنبيه قبل الأذان (0 إلى 30 — الافتراضي 3 دقائق).',
      },
      prayerSilenceMinutes: {
        type: Type.NUMBER,
        description: 'مدة كتم الصوت التلقائي الدائمة من بداية أذان الظهر/العصر/المغرب/العشاء بالدقائق (5 إلى 90 — الافتراضي 20).',
      },
      fajrSilenceMinutes: {
        type: Type.NUMBER,
        description: 'مدة كتم الصوت التلقائي الدائمة من بداية أذان الفجر بالدقائق (5 إلى 90 — الافتراضي 30).',
      },
      oneTimeSilenceMinutes: {
        type: Type.NUMBER,
        description: 'تعديل مؤقت لمرة واحدة فقط لمدة كتم الصلاة بالدقائق (5 إلى 120، أو 0 لإلغائه) ثم يعود تلقائياً للوضع الطبيعي.',
      },
      oneTimeSilenceDateKey: {
        type: Type.STRING,
        description: 'تاريخ اليوم (YYYY-MM-DD) الذي يُطبّق فيه التعديل المؤقت لمدة الصمت.',
      },
      lowEnergyDateKey: {
        type: Type.STRING,
        description: 'تاريخ اليوم (YYYY-MM-DD) لتفعيل وضع اليوم الهادئ / الطاقة المنخفضة، أو سلسلة فارغة "" لإلغائه.',
      },
      defaultSnoozeMinutes: {
        type: Type.NUMBER,
        description: 'مدة التأجيل الافتراضية لزر تأجيل التنبيهات بالدقائق: 5 أو 10 أو 15 فقط (الافتراضي 5).',
      },
      soundRepeats: {
        type: Type.OBJECT,
        description: 'تخصيص عدد رنات التنبيه لكل تصنيف (1 أو 2 أو 3 أو 4 أو "continuous" للرنين المستمر حتى الإيقاف).',
        properties: {
          prayer: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          water: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          medication: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          focus_work: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          walk_health: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          sleep_suhoor: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          meeting_event: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
          general: { type: Type.STRING, description: '1 | 2 | 3 | 4 | continuous' },
        },
      },
      careerTrack: {
        type: Type.STRING,
        description: 'المجال أو المسار المهني والدراسي للمستخدم (مثال: برمجة، تصميم، طب، إدارة، دراسة).',
      },
      workEnabled: {
        type: Type.BOOLEAN,
        description: 'true إذا بدأ المستخدم وظيفة بمواعيد ثابتة، false في حالة التفرغ للكورسات فقط.',
      },
      workStart24: {
        type: Type.STRING,
        description: 'حقل تقني لبداية دوام الشغل بصيغة HH:MM (مثال 09:00).',
      },
      workEnd24: {
        type: Type.STRING,
        description: 'حقل تقني لنهاية دوام الشغل بصيغة HH:MM (مثال 17:00).',
      },
      workDays: {
        type: Type.ARRAY,
        items: { type: Type.NUMBER },
        description: 'أيام الشغل الأسبوعية (0=الأحد .. 6=السبت).',
      },
      currentCityName: {
        type: Type.STRING,
        description: 'اسم المدينة والدولة الحالية عند السفر أو الانتقال (مثال: برلين · ألمانيا).',
      },
      currentTimeZone: {
        type: Type.STRING,
        description: 'المنطقة الزمنية IANA (مثال: Africa/Cairo أو Europe/Berlin أو Europe/London أو Asia/Riyadh).',
      },
      currentLat: { type: Type.NUMBER, description: 'خط العرض الجغرافي للمدينة الجديدة.' },
      currentLng: { type: Type.NUMBER, description: 'خط الطول الجغرافي للمدينة الجديدة.' },
      priorityOrderAr: { type: Type.STRING, description: 'ترتيب الأولويات المحدّث للمستخدم.' },
      personalNotes: { type: Type.STRING, description: 'ملاحظات أو قواعد حياتية دائمة تُحفظ في الدستور.' },
    },
    required: ['summaryAr'],
  },
};

export const proposeMemoryActionsDeclaration: FunctionDeclaration = {
  name: 'propose_memory_actions',
  description:
    'حفظ أو تحديث أو حذف قاعدة أو مبدأ شخصي دائم في «ذاكرة Gemini الدائمة» بـ Firestore حتى يتذكرها المساعد تلقائياً في كل جلسة ولا يضطر المستخدم لإعادة شرحها.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      summaryAr: {
        type: Type.STRING,
        description: 'ملخص عربي مختصر لما سيُحفظ في ذاكرة Gemini الدائمة.',
      },
      memoryActions: {
        type: Type.ARRAY,
        description: 'قائمة القواعد المراد حفظها أو حذفها من الذاكرة الدائمة.',
        items: {
          type: Type.OBJECT,
          properties: {
            operation: {
              type: Type.STRING,
              description: 'نوع العملية: add (إضافة قاعدة جديدة) أو update (تعديل قاعدة موجودة) أو remove (حذف قاعدة قديمة).',
            },
            memoryId: {
              type: Type.STRING,
              description: 'معرف القاعدة عند الحذف أو التحديث.',
            },
            category: {
              type: Type.STRING,
              description: 'التصنيف: priority أو sleep أو fasting أو hydration أو work_devops أو travel أو general.',
            },
            ruleText: {
              type: Type.STRING,
              description: 'نص القاعدة أو التفضيل الشخصي الواضح بصياغة مختصرة ودقيقة.',
            },
          },
          required: ['operation', 'category', 'ruleText'],
        },
      },
    },
    required: ['summaryAr', 'memoryActions'],
  },
};
