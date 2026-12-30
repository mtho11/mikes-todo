export type ID = string;
/** Local calendar date, YYYY-MM-DD. */
export type DateStr = string;
export type Status = 'open' | 'completed' | 'canceled';
/** A label on an open to-do. "Done" is not stored here: it is `status: 'completed'`. */
export type Progress = 'in-progress' | 'priority';
export type Bucket = 'inbox' | 'anytime' | 'someday';

export interface ChecklistItem {
  id: ID;
  title: string;
  done: boolean;
}

export interface Task {
  id: ID;
  title: string;
  notes: string;
  /** Format the notes as Markdown. Plain text when absent. */
  markdown?: boolean;
  status: Status;
  progress?: Progress | null;
  completedAt: number | null;
  trashedAt: number | null;
  bucket: Bucket;
  /** "When": the day the to-do appears in Today. */
  startDate: DateStr | null;
  evening: boolean;
  /** Last day of a date range that begins on startDate. Read it with `endOf`. */
  endDate?: DateStr | null;
  deadline: DateStr | null;
  /** HH:mm on startDate. */
  reminder: string | null;
  /** "date time" of the last reminder shown, so it fires once. */
  remindedAt: string | null;
  areaId: ID | null;
  projectId: ID | null;
  headingId: ID | null;
  tagIds: ID[];
  checklist: ChecklistItem[];
  repeatId: ID | null;
  /** The completed to-do that created this repeat copy. */
  spawnedFrom: ID | null;
  order: number;
  todayOrder: number;
  createdAt: number;
}

export interface Project {
  id: ID;
  title: string;
  notes: string;
  markdown?: boolean;
  areaId: ID | null;
  status: Status;
  completedAt: number | null;
  trashedAt: number | null;
  bucket: 'anytime' | 'someday';
  startDate: DateStr | null;
  deadline: DateStr | null;
  tagIds: ID[];
  order: number;
  createdAt: number;
}

export interface Area {
  id: ID;
  title: string;
  order: number;
}

export interface Heading {
  id: ID;
  projectId: ID;
  title: string;
  order: number;
}

export interface Tag {
  id: ID;
  title: string;
  order: number;
}

export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

export interface RepeatConfig {
  /** "schedule" repeats on fixed dates; "completion" counts from when you finish. */
  mode: 'schedule' | 'completion';
  unit: RepeatUnit;
  interval: number;
  /** 0 = Sunday. Only used by weekly schedules. */
  weekdays: number[];
}

export type TaskTemplate = Pick<
  Task,
  'title' | 'notes' | 'markdown' | 'progress' | 'areaId' | 'projectId' | 'headingId' | 'tagIds' | 'checklist' | 'evening' | 'reminder'
> & {
  deadlineOffset: number | null;
  /** Days from the first day of a range to its last. */
  endOffset?: number | null;
};

export interface RepeatRule extends RepeatConfig {
  id: ID;
  template: TaskTemplate;
  anchor: DateStr;
  /** Next date a schedule creates a copy; null for "completion" rules. */
  nextDate: DateStr | null;
}

/** A file attached to the notes of a to-do or project. */
export interface Attachment {
  id: ID;
  /** A task or project. */
  ownerId: ID;
  /** The contents, in the `files` table. Copies of a to-do share them. */
  fileId: ID;
  name: string;
  type: string;
  size: number;
  createdAt: number;
}

/** Contents never change, so they sit outside the undo history. */
export interface StoredFile {
  id: ID;
  bytes: ArrayBuffer;
}

/** A dated note: something that happens from one day to another. Not a to-do. */
export interface CalendarEvent {
  id: ID;
  title: string;
  notes: string;
  markdown?: boolean;
  startDate: DateStr;
  /** The last day, when it lasts more than one. Read it with `endOf`. */
  endDate: DateStr | null;
  trashedAt: number | null;
  createdAt: number;
}

export interface Rows {
  events: CalendarEvent;
  attachments: Attachment;
  tasks: Task;
  projects: Project;
  areas: Area;
  headings: Heading;
  tags: Tag;
  rules: RepeatRule;
}
