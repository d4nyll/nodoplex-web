import { useState, useEffect } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  pointerWithin,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Search } from 'lucide-react';
import {
  api,
  NAMESPACE,
  TASK_STATUSES,
  getNodeTitle,
  type TaskStatus,
} from '../../api/client';
import type { components } from '../../api/schema';
import { KanbanColumn } from './KanbanColumn';
import { KanbanCard } from './KanbanCard';
import styles from './KanbanBoard.module.css';

type Task = components['schemas']['Task'];

// Drop on whatever is under the pointer. closestCorners on its own compares
// the corners of the dragged card with the corners of each column and card,
// so an empty column, which is much taller than a card, loses to a card in
// the next column or to the dragged card's own slot. The keyboard sensor has
// no pointer, so it keeps using closestCorners.
const collisionDetection: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  return underPointer.length > 0 ? underPointer : closestCorners(args);
};

interface KanbanBoardProps {
  onSelectTask: (task: Task) => void;
  refreshKey: number;
}

export function KanbanBoard({ onSelectTask, refreshKey }: KanbanBoardProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [parentTitles, setParentTitles] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [searchDebounced, setSearchDebounced] = useState('');
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounced(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Show loading whenever a fetch starts; the fetch effect clears it
  const fetchKey = JSON.stringify([searchDebounced, refreshKey, reloadCount]);
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (fetchKey !== prevFetchKey) {
    setPrevFetchKey(fetchKey);
    setLoading(true);
  }

  useEffect(() => {
    const fetchTasks = async () => {
      try {
        const { data } = await api.GET('/namespaces/{namespace}/nodes', {
          params: {
            path: { namespace: NAMESPACE },
            query: {
              type: 'task',
              search: searchDebounced || undefined,
              limit: 200,
            },
          },
        });
        if (data) {
          const taskNodes = data.nodes.filter((n): n is Task => n.type === 'task');
          setTasks(taskNodes);

          // Fetch parent titles for each task
          const titles: Record<string, string> = {};
          await Promise.all(
            taskNodes.map(async (task) => {
              const { data: parentData } = await api.GET('/namespaces/{namespace}/nodes/{id}/parents', {
                params: { path: { namespace: NAMESPACE, id: task.id } },
              });
              if (parentData && parentData.nodes.length > 0) {
                titles[task.id] = getNodeTitle(parentData.nodes[0]);
              }
            }),
          );
          setParentTitles(titles);
        }
      } finally {
        setLoading(false);
      }
    };
    fetchTasks();
  }, [searchDebounced, refreshKey, reloadCount]);

  const groupedTasks: Record<TaskStatus, Task[]> = {
    backlog: [],
    in_progress: [],
    done: [],
    blocked: [],
  };

  for (const task of tasks) {
    groupedTasks[task.status].push(task);
  }

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasks.find((t) => t.id === event.active.id);
    if (task) setActiveTask(task);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;

    // Determine the target status — over.id may be a column status or a card id
    let targetStatus: TaskStatus;
    if ((TASK_STATUSES as readonly string[]).includes(over.id as string)) {
      targetStatus = over.id as TaskStatus;
    } else {
      // Dropped over a card — resolve the column from that card's current status
      const overTask = tasks.find((t) => t.id === over.id);
      if (!overTask) return;
      targetStatus = overTask.status;
    }

    const task = tasks.find((t) => t.id === active.id);
    if (!task || task.status === targetStatus) return;

    // Optimistic update
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: targetStatus } : t)),
    );

    try {
      await api.PATCH('/namespaces/{namespace}/nodes/{id}', {
        params: { path: { namespace: NAMESPACE, id: task.id } },
        body: { status: targetStatus },
      });
    } catch {
      // Revert on failure
      setReloadCount((c) => c + 1);
    }
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }} />
          <input
            className={styles.searchInput}
            style={{ paddingLeft: 30 }}
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading && tasks.length === 0 ? (
        <div className={styles.loading}>Loading tasks...</div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className={styles.board}>
            {TASK_STATUSES.map((status) => (
              <KanbanColumn
                key={status}
                status={status}
                tasks={groupedTasks[status]}
                parentTitles={parentTitles}
                onTaskClick={onSelectTask}
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask && (
              <KanbanCard
                task={activeTask}
                parentTitle={parentTitles[activeTask.id]}
                onClick={() => {}}
              />
            )}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
