export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: T; label: string }[];
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div role="tablist" className="flex items-center gap-1 border-b border-border overflow-x-auto no-scrollbar -mx-1 px-1">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          role="tab"
          aria-selected={active === tab.key}
          onClick={() => onChange(tab.key)}
          className={`relative px-3.5 py-3 text-sm font-medium whitespace-nowrap transition-colors rounded-t-lg ${
            active === tab.key ? 'text-ink' : 'text-muted hover:text-ink hover:bg-black/[0.03]'
          }`}
        >
          {tab.label}
          {active === tab.key && (
            <span className="absolute left-0 right-0 -bottom-px h-[2px] bg-accent rounded-full" />
          )}
        </button>
      ))}
    </div>
  );
}
