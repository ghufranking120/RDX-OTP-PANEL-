import {useEffect, useRef, useState} from 'react';
import {Check, Moon, Palette, Sun} from 'lucide-react';
import {useApp} from '../../context/AppContext';
import {THEMES, type ThemeId} from '../../lib/themes';

export function ThemeSelectorDropdown({compact = false}: {compact?: boolean}) {
  const {theme, setTheme} = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const active = THEMES.find((t) => t.id === theme) || THEMES[0];

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Choose visual theme"
        aria-expanded={open}
        className="rdx-btn-secondary inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap"
      >
        <span
          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
          style={{backgroundColor: active.swatches.accent}}
          aria-hidden="true"
        />
        {!compact && <span className="hidden sm:inline">{active.name.split(' ')[0]}</span>}
        <Palette className="h-3.5 w-3.5 rdx-muted shrink-0" />
      </button>

      {open && (
        <div
          className="rdx-surface absolute right-0 z-50 mt-2 w-64 rounded-2xl border p-2 shadow-xl"
          role="menu"
          aria-label="Theme options"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="font-display text-xs font-bold rdx-heading">Choose Theme</span>
            <span className="text-[10px] font-medium rdx-muted">{THEMES.length} styles</span>
          </div>
          <div className="mt-1 space-y-1">
            {THEMES.map((item) => {
              const isSelected = item.id === theme;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTheme(item.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? 'rdx-accent-soft border font-semibold'
                      : 'border border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="flex shrink-0 overflow-hidden rounded-md border border-black/15">
                      <span className="h-5 w-2.5" style={{backgroundColor: item.swatches.sidebar}} />
                      <span className="h-5 w-2.5" style={{backgroundColor: item.swatches.accent}} />
                      <span className="h-5 w-2.5" style={{backgroundColor: item.swatches.canvas}} />
                    </span>
                    <span className="truncate rdx-heading">{item.name}</span>
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    {item.isDark ? (
                      <Moon className="h-3 w-3 rdx-muted" />
                    ) : (
                      <Sun className="h-3 w-3 rdx-muted" />
                    )}
                    {isSelected && <Check className="h-3.5 w-3.5 rdx-accent-text" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function ThemePickerGrid({
  onSelect,
}: {
  onSelect?: (id: ThemeId) => void;
}) {
  const {theme, setTheme, pushToast} = useApp();

  const handlePick = (id: ThemeId, name: string) => {
    setTheme(id);
    onSelect?.(id);
    pushToast('info', `Theme switched to ${name}.`);
  };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {THEMES.map((item) => {
        const selected = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handlePick(item.id, item.name)}
            className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all ${
              selected ? 'rdx-accent-soft ring-2 ring-offset-0' : 'rdx-surface hover:border-slate-400'
            }`}
            style={selected ? {borderColor: item.swatches.accent} : undefined}
          >
            {/* Mini Workspace Preview */}
            <div
              className="flex h-20 w-full overflow-hidden border-b border-black/10"
              style={{backgroundColor: item.swatches.canvas}}
            >
              <div
                className="flex w-11 shrink-0 flex-col gap-1.5 p-2"
                style={{backgroundColor: item.swatches.sidebar}}
              >
                <div className="h-2.5 w-full rounded" style={{backgroundColor: item.swatches.accent}} />
                <div className="h-1.5 w-4/5 rounded bg-white/25" />
                <div className="h-1.5 w-3/5 rounded bg-white/20" />
                <div className="h-1.5 w-4/5 rounded bg-white/15" />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-2.5">
                <div className="flex items-center justify-between">
                  <div className="h-2 w-16 rounded" style={{backgroundColor: item.swatches.accent, opacity: 0.75}} />
                  <div className="h-2.5 w-8 rounded" style={{backgroundColor: item.swatches.accent}} />
                </div>
                <div className="grid flex-1 grid-cols-2 gap-1.5">
                  <div
                    className="rounded-md border border-black/10"
                    style={{backgroundColor: item.swatches.surface}}
                  />
                  <div
                    className="rounded-md border border-black/10"
                    style={{backgroundColor: item.swatches.surface}}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-1 items-start justify-between gap-2 p-3.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="font-display text-sm font-bold rdx-heading">{item.name}</p>
                  {item.isDark ? (
                    <Moon className="h-3.5 w-3.5 rdx-muted" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 rdx-muted" />
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed rdx-muted">{item.description}</p>
              </div>
              {selected && (
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                  style={{backgroundColor: item.swatches.accent}}
                >
                  <Check className="h-3 w-3" />
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
