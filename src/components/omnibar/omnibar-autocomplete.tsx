"use client";

// ---------------------------------------------------------------------------
// Autocomplete suggestions data
// ---------------------------------------------------------------------------

export type AutocompleteOption = {
  trigger: string;
  insertText: string;
  description: string;
  category: string;
  section: "display" | "filter" | "sort";
};

const ALL_SUGGESTIONS: AutocompleteOption[] = [
  { trigger: "show favicon",      insertText: "show favicon",      description: "Show favicon icons",                          category: "Display", section: "display" },
  { trigger: "show title",        insertText: "show title",        description: "Show link titles",                            category: "Display", section: "display" },
  { trigger: "show description",  insertText: "show description",  description: "Show link descriptions",                     category: "Display", section: "display" },
  { trigger: "show rating",       insertText: "show rating",       description: "Show star ratings",                          category: "Display", section: "display" },
  { trigger: "show dates",        insertText: "show dates",        description: "Show capture dates",                         category: "Display", section: "display" },
  { trigger: "show visits",       insertText: "show visits",       description: "Show visit counts",                          category: "Display", section: "display" },
  { trigger: "show source",       insertText: "show source",       description: "Show import source label",                   category: "Display", section: "display" },
  { trigger: "show favicon only", insertText: "show favicon only", description: "Show ONLY favicons, hide everything else",   category: "Display", section: "display" },
  { trigger: "show all",          insertText: "show all",          description: "Show all link elements",                     category: "Display", section: "display" },
  { trigger: "hide favicon",      insertText: "hide favicon",      description: "Hide favicon icons",                         category: "Display", section: "display" },
  { trigger: "hide title",        insertText: "hide title",        description: "Hide link titles",                           category: "Display", section: "display" },
  { trigger: "hide description",  insertText: "hide description",  description: "Hide link descriptions",                    category: "Display", section: "display" },
  { trigger: "hide rating",       insertText: "hide rating",       description: "Hide star ratings",                          category: "Display", section: "display" },
  { trigger: "hide dates",        insertText: "hide dates",        description: "Hide capture dates",                         category: "Display", section: "display" },
  { trigger: "hide visits",       insertText: "hide visits",       description: "Hide visit counts",                          category: "Display", section: "display" },
  { trigger: "hide source",       insertText: "hide source",       description: "Hide import source label",                   category: "Display", section: "display" },
  { trigger: "list view",         insertText: "list view",         description: "Single-column list layout",                  category: "View",  section: "display" },
  { trigger: "grid view",         insertText: "grid view",         description: "Multi-column card grid",                     category: "View",  section: "display" },
  { trigger: "cards view",        insertText: "cards view",        description: "Multi-column card grid",                     category: "View",  section: "display" },
  { trigger: "masonry view",      insertText: "masonry view",      description: "Masonry-style layout",                      category: "View",  section: "display" },
  { trigger: "youtube view",      insertText: "youtube view",      description: "Video playlist format",                     category: "View",  section: "display" },
  { trigger: "twitter view",      insertText: "twitter view",      description: "Social feed format",                        category: "View",  section: "display" },
  { trigger: "size sm",           insertText: "size sm",           description: "Small favicon size",                        category: "Size",  section: "display" },
  { trigger: "size md",           insertText: "size md",           description: "Medium favicon size",                       category: "Size",  section: "display" },
  { trigger: "size lg",           insertText: "size lg",           description: "Large favicon size",                        category: "Size",  section: "display" },
  { trigger: "tag:",              insertText: "tag:",              description: "Filter by tag name",                        category: "Fields", section: "filter" },
  { trigger: "domain:",           insertText: "domain:",           description: "Search by URL domain",                      category: "Fields", section: "filter" },
  { trigger: "title:",            insertText: "title:",            description: "Search by page title",                      category: "Fields", section: "filter" },
  { trigger: "url:",              insertText: "url:",              description: "Search by full URL",                        category: "Fields", section: "filter" },
  { trigger: "notes:",            insertText: "notes:",            description: "Search within notes",                       category: "Fields", section: "filter" },
  { trigger: "source:",           insertText: "source:",           description: "Filter by source (manual, api)",            category: "Fields", section: "filter" },
  { trigger: "added ",            insertText: "added ",            description: "Filter by date added (e.g. added last week)",        category: "Date",   section: "filter" },
  { trigger: "visited ",          insertText: "visited ",          description: "Filter by last visited date",                         category: "Date",   section: "filter" },
  { trigger: "modified ",         insertText: "modified ",         description: "Filter by last modified date",                        category: "Date",   section: "filter" },
  { trigger: "visit count",       insertText: "visit count:",      description: "Filter by visit count (e.g. visit count: 5+)",       category: "Filter", section: "filter" },
  { trigger: "sort by date",      insertText: "sort by date",      description: "Sort by date added",                      category: "Sort", section: "sort" },
  { trigger: "sort by title",     insertText: "sort by title",     description: "Sort alphabetically",                     category: "Sort", section: "sort" },
  { trigger: "sort by visits",    insertText: "sort by visits",    description: "Sort by visit count",                     category: "Sort", section: "sort" },
  { trigger: "sort by rating",    insertText: "sort by rating",    description: "Sort by rating",                          category: "Sort", section: "sort" },
];

// ---------------------------------------------------------------------------
// Matching logic
// ---------------------------------------------------------------------------

export function getAutocompleteSuggestions(prefix: string): AutocompleteOption[] {
  if (!prefix.trim()) return [];
  const q = prefix.toLowerCase();
  return ALL_SUGGESTIONS
    .filter((s) => s.trigger.toLowerCase().includes(q))
    .slice(0, 8);
}

export function getAutocompleteSuggestionsBySection(
  prefix: string
): { display: AutocompleteOption[]; filter: AutocompleteOption[]; sort: AutocompleteOption[] } {
  if (!prefix.trim()) return { display: [], filter: [], sort: [] };
  const q = prefix.toLowerCase();
  const all = ALL_SUGGESTIONS.filter((s) => s.trigger.toLowerCase().includes(q));
  return {
    display: all.filter((s) => s.section === "display"),
    filter: all.filter((s) => s.section === "filter"),
    sort: all.filter((s) => s.section === "sort"),
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

type OmnibarAutocompleteProps = {
  options: AutocompleteOption[];
  selectedIndex: number;
  onSelect: (option: AutocompleteOption) => void;
  onHover: (index: number) => void;
  glassStyle?: OmnibarProps["glassStyle"];
};

type OmnibarProps = {
  glassStyle?: {
    bg: string;
    border: string;
    blur: number;
    shadow: string;
    contentBg: string;
    isLight: boolean;
    text: string;
    textSecondary: string;
    textMuted: string;
  };
};

export function OmnibarAutocomplete({
  options,
  selectedIndex,
  onSelect,
  onHover,
  glassStyle,
}: OmnibarAutocompleteProps) {
  return (
    <div
      className="absolute left-0 right-0 z-50 mt-1 rounded-xl overflow-hidden border"
      style={{
        background: glassStyle?.contentBg ?? "rgba(11,14,20,0.95)",
        backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(16px)",
        WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(16px)",
        borderColor: glassStyle?.border ?? "rgba(255,255,255,0.1)",
        boxShadow: glassStyle?.shadow,
      }}
    >
      <div className="py-1 max-h-[280px] overflow-y-auto">
        {options.map((opt, i) => (
          <button
            key={`${opt.trigger}-${opt.category}`}
            type="button"
            className="w-full flex items-center gap-3 px-3 py-2 text-left transition-colors"
            style={{
              background: i === selectedIndex
                ? glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"
                : "transparent",
              color: glassStyle?.text ?? "#e2e8f0",
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(opt);
            }}
            onMouseEnter={() => onHover(i)}
          >
            <span
              className="text-[11px] font-mono font-semibold shrink-0"
              style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)" }}
            >
              {opt.trigger}
            </span>
            <span className="text-[11px] truncate" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.5)" }}>
              {opt.description}
            </span>
            <span
              className="text-[9px] uppercase tracking-wider ml-auto shrink-0"
              style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.25)" }}
            >
              {opt.category}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
