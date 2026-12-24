import { useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import type { SportEvent } from '@/types/event';
import { isBye } from '@/types/participant';
import { entryNameMap } from '@/services/eventService';

function Slot({ index, label, seed, bye, disabled, selected, onPick }: {
  index: number; label: string; seed?: number; bye: boolean; disabled: boolean; selected: boolean; onPick: () => void;
}) {
  const id = String(index);
  const drag = useDraggable({ id, disabled });
  const drop = useDroppable({ id });
  return (
    <div
      ref={(n) => { drag.setNodeRef(n); drop.setNodeRef(n); }}
      style={{ transform: CSS.Translate.toString(drag.transform), zIndex: drag.isDragging ? 20 : undefined }}
      className={`flex items-center gap-2 rounded-lg border px-2 py-2 text-sm transition-colors ${
        selected ? 'border-accent bg-accent-dim' : drop.isOver ? 'border-accent bg-accent-dim/60' : bye ? 'border-dashed border-border bg-canvas text-muted' : 'border-border bg-surface'
      } ${drag.isDragging ? 'shadow-pop opacity-90' : ''}`}
    >
      {!disabled && (
        <button {...drag.listeners} {...drag.attributes} aria-label={`Drag ${label}`} className="cursor-grab text-muted touch-none p-0.5"><GripVertical size={14} /></button>
      )}
      <button onClick={onPick} disabled={disabled} className="flex-1 min-w-0 flex items-center gap-2 text-left" aria-pressed={selected}>
        {seed !== undefined && <span className="text-[10px] font-semibold tabular bg-ink text-white rounded px-1.5 py-0.5">{seed}</span>}
        <span className={`truncate ${bye ? 'italic' : 'text-ink'}`}>{bye ? 'BYE' : label}</span>
        {bye && <span className="text-[9px] tracking-wide text-muted">ADVANCES OPPONENT</span>}
      </button>
    </div>
  );
}

/** Visual draw editor: drag a slot onto another to swap, or click two slots. BYEs can be moved like anyone else. */
export function DrawEditor({ event, disabled, onSwap }: { event: SportEvent; disabled: boolean; onSwap: (i: number, j: number) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const draw = event.draw;
  if (!draw) return null;
  const names = entryNameMap(event);

  const pick = (i: number) => {
    if (picked === null) return setPicked(i);
    if (picked !== i) onSwap(picked, i);
    setPicked(null);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setPicked(null);
    if (e.over && e.active.id !== e.over.id) onSwap(Number(e.active.id), Number(e.over.id));
  };

  return (
    <div>
      {!disabled && <p className="text-xs text-muted mb-3">Drag a position onto another to swap them, or click two positions. Drop a BYE next to a participant to assign it.</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[560px] overflow-y-auto pr-1">
          {Array.from({ length: draw.size / 2 }, (_, p) => (
            <div key={p} className="rounded-card border border-border bg-surface p-2.5">
              <p className="text-[10px] font-medium text-muted mb-1.5 uppercase tracking-wide">Match {p + 1}</p>
              <div className="flex flex-col gap-1.5">
                {[p * 2, p * 2 + 1].map((i) => {
                  const id = draw.slots[i];
                  return <Slot key={i} index={i} label={names.get(id) ?? '?'} seed={isBye(id) ? undefined : event.seeds[id]} bye={isBye(id)} disabled={disabled} selected={picked === i} onPick={() => pick(i)} />;
                })}
              </div>
            </div>
          ))}
        </div>
      </DndContext>
    </div>
  );
}
