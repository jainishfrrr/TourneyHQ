import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import type { TieFormat, TieFixtureDef } from '@/types/team';
import { MATCH_CATEGORIES } from '@/data/sports';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/primitives';
import { uid } from '@/utils/id';

function Row({ def, index, disabled, canDelete, onChange, onDelete }: {
  def: TieFixtureDef; index: number; disabled?: boolean; canDelete: boolean;
  onChange: (d: TieFixtureDef) => void; onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: def.id, disabled });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}
      className="flex items-center gap-2 bg-surface border border-border rounded-lg px-2.5 py-2">
      <button {...attributes} {...listeners} disabled={disabled} aria-label="Drag to reorder" className="cursor-grab text-muted p-1 touch-none disabled:opacity-30">
        <GripVertical size={16} />
      </button>
      <span className="w-5 text-sm font-display font-semibold text-ink/70 tabular">{index + 1}</span>
      <Select aria-label={`Match ${index + 1} type`} className="flex-1 h-9" disabled={disabled} value={def.category}
        onChange={(e) => onChange({ ...def, category: e.target.value })}>
        {Object.entries(MATCH_CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
      </Select>
      <button disabled={disabled || !canDelete} onClick={onDelete} aria-label={`Delete match ${index + 1}`}
        className="p-1.5 rounded-md text-muted hover:text-danger hover:bg-danger-dim disabled:opacity-30">
        <Trash2 size={15} />
      </button>
    </div>
  );
}

/** Configurable team tie: add / remove / reorder matches, change types, required wins, early finish. */
export function TieFormatBuilder({ value, onChange, disabled }: { value: TieFormat; onChange: (f: TieFormat) => void; disabled?: boolean }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const n = value.fixtures.length;
  const set = (patch: Partial<TieFormat>) => onChange({ ...value, ...patch });

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = value.fixtures.findIndex((f) => f.id === e.active.id);
    const to = value.fixtures.findIndex((f) => f.id === e.over!.id);
    set({ fixtures: arrayMove(value.fixtures, from, to) });
  };

  return (
    <div className="flex flex-col gap-4">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={value.fixtures.map((f) => f.id)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col gap-1.5">
            {value.fixtures.map((f, i) => (
              <Row key={f.id} def={f} index={i} disabled={disabled} canDelete={n > 1}
                onChange={(d) => set({ fixtures: value.fixtures.map((x) => (x.id === f.id ? d : x)) })}
                onDelete={() => {
                  const fixtures = value.fixtures.filter((x) => x.id !== f.id);
                  set({ fixtures, requiredWins: Math.min(value.requiredWins, fixtures.length) });
                }} />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      <Button variant="secondary" size="sm" className="self-start" disabled={disabled}
        onClick={() => set({ fixtures: [...value.fixtures, { id: uid('fx'), category: 'mens_singles' }] })}>
        <Plus size={14} /> Add match
      </Button>

      <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-4 pt-3 border-t border-border items-start">
        <label className="block">
          <span className="block text-sm font-medium text-ink/80 mb-1.5">Required wins</span>
          <Input type="number" min={1} max={n} disabled={disabled} value={value.requiredWins}
            onChange={(e) => set({ requiredWins: Math.max(1, Math.min(n, Number(e.target.value) || 1)) })} />
        </label>
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" disabled={disabled} checked={value.endEarly} onChange={(e) => set({ endEarly: e.target.checked })} />
            <span><span className="font-medium text-ink">End tie early</span><br /><span className="text-xs text-muted">The tie is decided as soon as a team reaches the required wins.</span></span>
          </label>
          <label className={`flex items-start gap-2 ${value.endEarly ? '' : 'opacity-50'}`}>
            <input type="checkbox" className="mt-1" disabled={disabled || !value.endEarly} checked={!value.endEarly || value.playAllMatches} onChange={(e) => set({ playAllMatches: e.target.checked })} />
            <span><span className="font-medium text-ink">Play all matches</span><br /><span className="text-xs text-muted">Keep remaining matches open after the tie is decided. Off = they are cancelled.</span></span>
          </label>
        </div>
      </div>
    </div>
  );
}
