import { FunctionDeclaration, Type } from '@google/genai';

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
      prayerDurations: {
        type: Type.OBJECT,
        description: 'مدة كل صلاة بالدقائق من الأذان؛ أرسل المطلوب تغييره فقط.',
        properties: {
          fajr: { type: Type.NUMBER, description: 'الفجر 30–50 (الافتراضي 40).' },
          dhuhr: { type: Type.NUMBER, description: 'الظهر 20–30 (الافتراضي 20).' },
          asr: { type: Type.NUMBER, description: 'العصر 20–30 (الافتراضي 20).' },
          maghrib: { type: Type.NUMBER, description: 'المغرب 20–30 (الافتراضي 20).' },
          isha: { type: Type.NUMBER, description: 'العشاء 20–30 (الافتراضي 20).' },
          jumuah: { type: Type.NUMBER, description: 'الجمعة 40–60 (الافتراضي 50).' },
        },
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
