/**
 * What DayRhythm can really do, in one place. `fields` are the exact names in the tool schemas (checked by a
 * test), so an answer can never promise a detail the app does not store.
 */
export const HELP_TOPICS = [
  'overview', 'habits', 'tasks', 'events', 'alarms', 'meds', 'water', 'focus', 'prayer', 'settings', 'habit_prayer_link',
] as const;
export type HelpTopic = typeof HELP_TOPICS[number];

export interface HelpEntry {
  /** The real tool behind the topic; prayer times have none because they are read-only. */
  tool?: string;
  fields: readonly string[];
  text: string;
  /** Ready to copy or say as it is. */
  example: string;
}

export const REWARD = 'مفيش خانة مكافأة للعادة في التطبيق. تقدر تحدد أيام التكرار.';

export const HELP: Record<HelpTopic | 'shield' | 'activities' | 'memory', HelpEntry> = {
  overview: {
    fields: [],
    text: [
      'أقدر أساعدك في يومك كله في DayRhythm:',
      '• المهام: إضافة وتعديل وإنهاء وحذف، بالقوايم والتاريخ والساعة والتكرار.',
      '• المواعيد والتقويم: حجز ونقل وإلغاء.',
      '• العادات: إضافة وإيقاف مؤقت وتسجيل إنجاز النهارده.',
      '• الأدوية والمكملات: المواعيد وتسجيل الجرعات (من غير نصايح طبية).',
      '• المية: تسجيل الكوبايات والهدف والسجل.',
      '• التركيز: بدء الجلسة وإيقافها وزيادة وقتها.',
      '• المنبه والتنبيه الشغال، ودرع الشاشة، والمهام الدورية زي ترويق الأوضة.',
      '• الهوايات والمشاريع، والحاجات اللي تحب أفتكرها عنك.',
      '• إعدادات التطبيق: النوم والصيام والهدوء والبطارية والمظهر وغيرها.',
      '• أقولك جدولك ومهامك ومواقيت الصلاة، والمواقيت نفسها ما بتتغيرش من هنا.',
      'أي تغيير بعرضه عليك الأول، ومش بيتنفذ غير لما توافق.',
    ].join('\n'),
    example: 'ضيف مهمة أكلم أحمد بكرة الساعة 8 بالليل',
  },
  habits: {
    tool: 'propose_habit_actions', fields: ['title', 'anchor', 'durationMin', 'daysOfWeek', 'status', 'skipOnFasting'],
    text: 'قولّي اسم العادة، ووقتها مرتبط بإيه، ومدتها وأيام التكرار. ممكن تحدد حالية ولا مستقبلية، ولو تحب تتخطّاها أيام الصيام.',
    example: 'ضيف عادة شرب مية بعد الفجر',
  },
  habit_prayer_link: {
    tool: 'propose_habit_actions', fields: ['anchor'],
    text: 'أقدر أربط العادة بعد الفجر أو الظهر أو العصر أو المغرب أو العشاء، وكمان قبل المغرب.',
    example: 'ضيف عادة شرب مية بعد الفجر',
  },
  tasks: {
    tool: 'propose_task_actions',
    fields: ['title', 'taskListId', 'scheduledDate', 'scheduledTime', 'prayerAnchor', 'durationMin', 'priority', 'recurrence', 'subtasks', 'notes'],
    text: 'قولّي اسم المهمة، والقائمة، والتاريخ والساعة أو قبل أو بعد صلاة. ممكن تضيف المدة والأولوية والتكرار وخطوات وملاحظات.',
    example: 'ضيف مهمة أكلم أحمد بكرة',
  },
  alarms: {
    tool: 'propose_alarm_actions', fields: ['operation', 'minutes'],
    text: 'المنبه الجديد مهمة بميعاد. حدّد الساعة وصبح ولا بالليل، وممكن تحدد اليوم. لو التنبيه بيرن، ممكن توقفه أو تأجّله ٥ أو ١٠ أو ١٥ دقيقة.',
    example: 'حط منبه الساعة ٧ الصبح',
  },
  events: {
    tool: 'propose_calendar_actions', fields: ['title', 'dateIso', 'startTime24', 'durationMinutes', 'description', 'recurrenceRule'],
    text: 'قولّي اسم الحدث والتاريخ ووقت البداية والمدة، وممكن تضيف وصف وتكرار يومي أو أسبوعي.',
    example: 'ضيف اجتماع الفريق بكرة الساعة ١٠ الصبح لمدة ساعة',
  },
  meds: {
    tool: 'propose_medication_actions', fields: ['name', 'times24', 'daysOfWeek', 'courseEndDate', 'remainingDoses', 'doseNote'],
    text: 'قولّي اسم الدوا ومواعيد الجرعات وأيامها. ممكن تضيف تاريخ نهاية الكورس وعدد الجرعات الباقية وملاحظة. الجرعة نفسها يحددها الدكتور أو الصيدلي، مش أنا.',
    example: 'ضيف دوا فيتامين د الساعة ٩ الصبح',
  },
  focus: {
    tool: 'propose_focus_actions', fields: ['operation', 'minutes'],
    text: 'حدّد مدة جلسة التركيز بالدقايق. ممكن توقفها مؤقتًا أو تكمّلها أو تزود ٥ دقايق أو تنهيها.',
    example: 'ابدأ تركيز ٢٥ دقيقة',
  },
  water: {
    tool: 'propose_hydration_actions', fields: ['cups', 'dateIso'],
    text: 'قولّي عدد كوبايات المية اللي شربتها، ولو في يوم فات حدّد اليوم.',
    example: 'شربت كوباية',
  },
  settings: {
    tool: 'update_app_settings', fields: ['patch'],
    text: 'ممكن تغيّر مثلًا ميعاد النوم وعدد ساعات النوم المستهدف.',
    example: 'خلي ميعاد النوم الساعة ١١ بالليل',
  },
  prayer: {
    fields: [],
    text: 'مواقيت الصلاة ومدتها وفترات الصمت للصلاة والفجر والموقع للعرض بس، مش بيتغيّروا من الشات.',
    example: 'المغرب الساعة كام؟',
  },
  shield: {
    tool: 'propose_shield_actions', fields: ['operation', 'minutes'],
    text: 'ممكن تشغّل درع الشاشة أو تقفله أو توقفه مؤقتًا بعدد دقايق تحدده.', example: 'اقفل درع الشاشة',
  },
  activities: {
    tool: 'propose_creative_actions', fields: ['name', 'cadence', 'goalCount', 'sessionMinutes', 'scheduledTime24'],
    text: 'قولّي اسم النشاط والتكرار والهدف ومدة الجلسة وميعادها.', example: 'ضيف نشاط رسم كل يوم لمدة نص ساعة',
  },
  memory: {
    tool: 'propose_memory_actions', fields: ['ruleText'],
    text: 'قولّي المعلومة اللي عايزني أفتكرها.', example: 'افتكر إني بحب أمشي بالليل',
  },
};

export const renderHelp = (topic: keyof typeof HELP): string => `${HELP[topic].text}\nمثال: ${HELP[topic].example}`;
