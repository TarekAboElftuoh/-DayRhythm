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

export * from './declarationsProfile';
