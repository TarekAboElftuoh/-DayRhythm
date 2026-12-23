import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  AppLanguage,
  AppSettingsPatch,
  CalendarActionProposal,
  CalendarExecutionResult,
  CreativeActivityActionProposal,
  CreativeActivityPlacement,
  CreativeExecutionResult,
  DynamicHabit,
  GeoLocation,
  GoogleCalendarEventItem,
  DayTask,
  HabitActionProposal,
  HabitExecutionResult,
  LifeProfile,
  MedicationActionProposal,
  MedicationExecutionResult,
  MedicationItem,
  MemoryActionProposal,
  MemoryCategory,
  MemoryItem,
  PersistedChatMessage,
  ResolvedHabitPlacement,
  SettingsSnapshotContext,
  TaskActionProposal,
  TaskExecutionResult,
  UnifiedSettingsPatch,
} from '../../types/dayrhythm';
import type { AiRuntimeActions } from '../../types/rhythm/aiActions';

export type AssistantMode = 'chat' | 'maps' | 'search';
/** A lane the user picked for the next message only. */
export type LaneOverride = Exclude<AssistantMode, 'chat'>;
export type SidebarTab = 'memories' | 'events' | 'tasks';

export interface GeminiAssistantViewProps {
  isActive: boolean;
  language: AppLanguage;
  activeLocation: GeoLocation;
  contextSummary: string;
  needsAuth: boolean;
  authUser: User | null;
  isLoggingIn: boolean;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  medications: MedicationItem[];
  creativePlacements: CreativeActivityPlacement[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  loadingEvents: boolean;
  messages: PersistedChatMessage[];
  onChangeMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
  onResetChat: (targetMode: AssistantMode) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[]; queued?: boolean }>;
  onExecuteTaskActions: (
    taskActions: TaskActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[]; queued?: boolean }>;
  onExecuteMedicationActions: (
    medicationActions: MedicationActionProposal[],
    linkedCalendarIds?: Record<string, string>
  ) => Promise<MedicationExecutionResult[]>;
  onExecuteCreativeActions: (
    creativeActions: CreativeActivityActionProposal[],
    linkedCalendarIds?: Record<string, string>
  ) => Promise<CreativeExecutionResult[]>;
  onExecuteHabitActions?: (habitActions: HabitActionProposal[]) => Promise<HabitExecutionResult[]>;
  onLogTierZeroWater?: () => boolean;
  runtimeActions?: AiRuntimeActions;
  onApplyProfileUpdates: (patch: Partial<LifeProfile>) => void;
  onApplyAppSettings?: (patch: AppSettingsPatch) => void;
  onApplySettingsPatch?: (patch: UnifiedSettingsPatch) => Promise<void> | void;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  dayState?: import('../../ai/localReadState').GeminiDayState;
  onExecuteMemoryActions: (memoryActions: MemoryActionProposal[]) => void;
  onOpenLifeProfile: () => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  autoStartVoice?: boolean;
  onConsumeAutoStartVoice?: () => void;
  memoryCount: number;
  memories: MemoryItem[];
  lifeProfile: LifeProfile;
  firestoreSynced: boolean;
  onAddMemory: (input: {
    category: MemoryCategory;
    ruleText: string;
    source?: MemoryItem['source'];
  }) => void;
  onUpdateMemory: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
  onSaveCloudApiUrl?: (url: string) => void;
}

export interface QueuedChatMessage {
  id: string;
  text: string;
  mode: AssistantMode;
}

export interface QuickActionChip {
  label: string;
  emoji: string;
  prompt: string;
}

export const SUGGESTED_PROMPTS: Record<AssistantMode, string[]> = {
  chat: [
    'راجع جدولي المتبقي اليوم وفق إعداداتي ونبّهني عند وجود أي تعارض',
    'أريد إضافة دواء أو مكمل جديد — اقترح أنسب موعد علمي وجدولي واحجزه في التقويم',
    'تغيّر وزني — حدّث الوزن في الإعدادات وأعد حساب أكواب المياه اليومية',
  ],
  maps: [
    'أقرب المساجد المفتوحة لصلاة الجماعة بالقرب من موقعي الحالي',
    'أقرب أماكن استراحة ووجبات صحية خفيفة في طريقي',
    'أقرب صيدلية بالقرب من موقعي الآن',
  ],
  search: [
    'حالة الطقس اليوم في موقعي وتأثيرها على احتياج شرب المياه',
    'ما علاج الصداع النصفي ومتى أراجع الطبيب؟',
    'أفضل الأوقات العلمية لتناول الفيتامينات والمكملات اليومية',
  ],
};

export const QUICK_ACTION_CHIPS: QuickActionChip[] = [
  {
    label: 'أنا مرهق — رتّب يومي',
    emoji: '🛌',
    prompt: 'أنا مرهق وطاقتي قليلة، نظّم باقي يومي بهدوء وخفف المهام غير الضرورية',
  },
  {
    label: 'جدولة المكملات',
    emoji: '💊',
    prompt: 'افحص مواعيد المكملات والعلاجات الحالية وجدولها في التقويم بدون تعارض مع الصيام والصلوات',
  },
  {
    label: 'فحص التعارضات',
    emoji: '🕌',
    prompt: 'افحص جدول اليوم بالكامل وتأكد من عدم وجود تعارض مع الصلوات والنوم',
  },
  {
    label: 'قيلولة تعويضية',
    emoji: '⏱️',
    prompt: 'احجز لي قيلولة تعويضية لمدة 25 دقيقة بعيداً عن أوقات الصلاة',
  },
];

/** Local Only shows just what Tier-0 can run without Gemini. */
export const LOCAL_ACTION_CHIPS: QuickActionChip[] = [
  { label: 'شربت كوباية', emoji: '💧', prompt: 'شربت كوباية' },
  { label: 'جدولي النهارده', emoji: '📅', prompt: 'جدولي النهارده' },
  { label: 'سجل المية', emoji: '📊', prompt: 'وريني سجل المية آخر 7 يوم' },
];

export const MEMORY_CATEGORIES: MemoryCategory[] = [
  'priority',
  'sleep',
  'fasting',
  'hydration',
  'work_devops',
  'travel',
  'general',
];
