// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Gallery sections: a task list (TaskRow, TaskCheck, TaskRowMain, TaskTitle, TaskQuickInput) and the
// task filters as sidebar places (SidebarNav with an overdue count in the danger tone).

import { AlertCircle, CalendarDays, CheckCircle2, Circle, Flag, ListTodo, Plus } from "@/components/icons";
import { ListBar } from "../../list-bar";
import { SidebarNav } from "../../sidebar-nav";
import { SwatchDot } from "../../swatch-dot";
import { TaskCheck, TaskQuickInput, TaskRow, TaskRowMain, TaskTitle } from "../../tasks";
import { Text } from "../../text";
import { Pane, Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

const TASKS = [
  { id: "t1", title: "File the GST return", due: "Overdue", tone: "bad" as const, priority: "bad" as const, list: "Work", color: "#c2410c", done: false },
  { id: "t2", title: "Book the train to Kochi", due: "Today", tone: "primary" as const, priority: undefined, list: "Home", color: "#2563eb", done: false, selected: true },
  { id: "t3", title: "Renew the domain", due: "Oct 20", tone: "muted" as const, priority: "muted" as const, list: "Work", color: "#c2410c", done: true },
];

function TaskListDemo() {
  return (
    <Specimens>
      <Specimen label="Quick add, an open task (selected), a done task, priorities and due dates" wide>
        <Pane ground="surface" style={{ padding: 0 }}>
          <ListBar style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 16px" }}>
            <Plus className="xs-ic" data-tone="muted" aria-hidden="true" />
            <TaskQuickInput placeholder="Add a task (try “tomorrow”)" aria-label="Add a task" />
          </ListBar>
          {TASKS.map((task) => (
            <TaskRow key={task.id} selected={task.selected} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 16px" }}>
              <TaskCheck done={task.done} label={task.done ? "Mark incomplete" : "Mark complete"} style={{ marginTop: 2 }} />
              <TaskRowMain>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <TaskTitle done={task.done}>{task.title}</TaskTitle>
                  {task.priority ? <Flag className="xs-ic" data-size="xs" data-tone={task.priority} aria-hidden="true" /> : null}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <Text size="xs" tone={task.done ? "muted" : task.tone} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <CalendarDays className="xs-ic" data-size="xs" aria-hidden="true" />
                    {task.due}
                  </Text>
                  <Text size="xs" tone="muted" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <SwatchDot color={task.color} size="sm" />
                    {task.list}
                  </Text>
                </span>
              </TaskRowMain>
            </TaskRow>
          ))}
        </Pane>
      </Specimen>
    </Specimens>
  );
}

function TaskFiltersDemo() {
  const items = [
    { id: "all", label: "All", icon: ListTodo, count: 12 },
    { id: "pending", label: "Pending", icon: Circle, count: 9 },
    { id: "overdue", label: "Overdue", icon: AlertCircle, count: 2, bad: true },
    { id: "completed", label: "Completed", icon: CheckCircle2, count: 3 },
  ];
  return (
    <Specimens>
      <Specimen label="Filters as places: All current, Overdue counted in the danger tone">
        <Pane ground="surface2" style={{ width: 256, padding: 0 }}>
          <SidebarNav
            label="Tasks"
            current="all"
            groups={[{
              id: "filters",
              items: items.map(({ id, label, icon: Icon, count, bad }) => ({
                id,
                label,
                count,
                countTone: bad ? ("bad" as const) : ("muted" as const),
                icon: <Icon className="xs-ic" data-tone={bad ? "bad" : undefined} aria-hidden="true" />,
              })),
            }]}
          />
        </Pane>
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  {
    id: "task-list",
    title: "Task list",
    group: "Data",
    description: "TaskRow with its round TaskCheck and the TaskRowMain button, TaskTitle (struck through when done), and TaskQuickInput on a ListBar.",
    variants: 5,
    Demo: TaskListDemo,
    wide: true,
  },
  {
    id: "task-filters",
    title: "Task filters",
    group: "Navigation",
    description: "The Tasks app's filters as SidebarNav places, with each count; an overdue count takes countTone bad.",
    variants: 2,
    Demo: TaskFiltersDemo,
  },
];
