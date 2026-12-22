export const palette = {
  Спорт: "00ae77",
  Робота: "3182ee",
  Дім: "ff9914",
  Навчання: "9660ef",
};
type Slot = [number, number, string, keyof typeof palette];

// The original design example makes a stable contrast and alignment fixture.
export const sessions: Slot[][] = [
  [
    [7, 8, "Біг", "Спорт"],
    [9, 11.5, "Розробка", "Робота"],
    [12, 0, "Рахунок", "Дім"],
    [13, 14, "Обід", "Дім"],
    [15, 17, "Курс", "Навчання"],
  ],
  [
    [8, 9, "Йога", "Спорт"],
    [9.5, 11, "Зустріч", "Робота"],
    [11, 13, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14.5, 16, "Дизайн", "Робота"],
  ],
  [
    [7, 8, "Біг", "Спорт"],
    [9, 12, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14, 15, "Урок", "Навчання"],
    [16, 0, "Звіт", "Робота"],
  ],
  [
    [8, 9, "Йога", "Спорт"],
    [10, 11, "Дзвінок", "Робота"],
    [11, 12.5, "Рев’ю", "Робота"],
    [13, 14, "Обід", "Дім"],
    [15, 17, "Курс", "Навчання"],
  ],
  [
    [7, 8, "Біг", "Спорт"],
    [9, 10, "План", "Робота"],
    [10, 12, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14, 15.5, "Демо", "Робота"],
  ],
  [
    [9, 10, "Сніданок", "Дім"],
    [10, 12, "Похід", "Спорт"],
    [13, 14, "Обід", "Дім"],
    [14.5, 16.5, "Кіно", "Навчання"],
  ],
  [
    [9, 10, "Сніданок", "Дім"],
    [11, 12.5, "Басейн", "Спорт"],
    [13, 14, "Обід", "Дім"],
    [15, 16, "Читання", "Навчання"],
  ],
];
const errands = [
  "Купити каву",
  "Полити квіти",
  "Аптека",
  "Прання",
  "Купити корм",
  "Пошта",
  "План тижня",
];

export function fixtureDay(slots: Slot[], index: number) {
  const date = `2026-12-${14 + index}`;
  const at = (hour: number) =>
    new Date(Date.parse(`${date}T00:00:00+02:00`) + hour * 3600000).toISOString();
  const entries: Slot[] = [...slots, [0, 0, errands[index] ?? "", "Дім"]];
  const tasks = entries.map(([start, end, title, label], n) => ({
    __typename: "Task",
    id: String(90000 + index * 100 + n),
    title,
    project: { __typename: "Project", id: "90000", title: "Розпорядок", isDefault: false },
    kind: end ? "JOB" : "ONE_TIME",
    isDone: false,
    doneAt: null,
    completionOutcome: null,
    priority: "UNSET",
    startAt: end ? at(start) : null,
    endAt: end ? at(end) : null,
    dueAt: at(end ? end + 0.5 : start || 23.999),
    hasDueTime: !!start,
    isOverdue: false,
    timezone: "Europe/Kyiv",
    recurrenceRule: null,
    commentCount: 0,
    labels: [
      {
        __typename: "Label",
        id: String(90000 + Object.keys(palette).indexOf(label)),
        title: label,
        hexColor: palette[label],
      },
    ],
  }));
  return { __typename: "WeekDay", date, tasks, projections: [] };
}

export const session = {
  __typename: "Session",
  authenticated: true,
  csrfToken: null,
  expiresAt: null,
  use12HourTime: false,
  vikunjaUser: {
    __typename: "VikunjaUser",
    id: "1",
    username: "tester",
    timezone: "Europe/Kyiv",
    weekStart: 1,
    defaultProjectId: null,
  },
};

export function overlapDays() {
  const days = sessions.map(fixtureDay);
  days[1] = fixtureDay(
    [
      [8.5, 12.5, "Робота", "Робота"],
      [9, 0, "Розминка", "Спорт"],
      [10, 0, "Розминка", "Спорт"],
      [10, 0, "Вода", "Дім"],
      [11, 0, "Склянка теплої води", "Дім"],
      [15, 0, "Розминка", "Спорт"],
      [15, 0, "Випити води", "Дім"],
      [15, 0, "Перевірити пошту", "Робота"],
      [15.25, 0, "Кава", "Дім"],
    ],
    1,
  );
  days[2] = fixtureDay(
    [
      [8.5, 12.5, "Робота", "Робота"],
      [9, 11, "Зустріч", "Спорт"],
      [9.5, 10, "Дзвінок", "Навчання"],
    ],
    2,
  );
  days[0] = fixtureDay(
    [
      [9, 12, "Розробка", "Робота"],
      [10, 10.5, "Дзвінок", "Дім"],
      [11, 11.5, "Рев’ю", "Спорт"],
      [13, 14, "Обід", "Дім"],
    ],
    0,
  );
  const ticket = days[3]?.tasks.find((task) => task.title === "Прання");
  if (ticket)
    Object.assign(ticket, {
      title: "Купити квиток",
      startAt: "2026-12-17T09:00:00+02:00",
      endAt: "2026-12-17T11:00:00+02:00",
      dueAt: "2026-12-17T16:00:00+02:00",
      hasDueTime: true,
    });
  return days;
}
