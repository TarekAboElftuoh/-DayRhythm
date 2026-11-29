export interface CalendarActionProposal {
  operation: 'create' | 'update' | 'delete' | 'shift';
  eventId?: string;
  calendarId?: string;
  title: string;
  dateIso?: string;
  startTime24?: string;
  durationMinutes?: number;
  description?: string;
  recurrenceRule?: 'DAILY' | 'WEEKLY';
  byDays?: string[];
  applyToAllDays?: boolean;
}

export interface TaskActionProposal {
  operation: 'create' | 'update' | 'complete' | 'reopen' | 'delete';
  taskId?: string;
  taskListId?: string;
  title: string;
  notes?: string;
  dueDateIso?: string;
}

export interface MedicationActionProposal {
  operation: 'add' | 'update' | 'remove' | 'mark_taken';
  medicationId?: string;
  name: string;
  time24?: string;
  times24?: string[];
  daysOfWeek?: number[];
  doseNote?: string;
  courseEndDate?: string;
  remainingDoses?: number;
  totalDoses?: number;
  refillAlertDays?: number;
}

export interface CreativeActivityActionProposal {
  operation: 'add' | 'update' | 'remove' | 'log_session';
  activityId?: string;
  name: string;
  emoji?: string;
  cadence?: 'daily' | 'weekly' | 'monthly';
  goalCount?: number;
  weeklyGoalSessions?: number;
  sessionMinutes?: number;
  scheduledTime24?: string;
  expiresOnDate?: string;
}

export interface MemoryActionProposal {
  operation: 'add' | 'update' | 'remove';
  memoryId?: string;
  category: 'priority' | 'sleep' | 'fasting' | 'hydration' | 'work_devops' | 'travel' | 'general';
  ruleText: string;
}
