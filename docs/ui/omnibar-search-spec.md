# Functional Specification: Omnibar Search & Facet Engine

## 1. System Objective

To implement a unified, keyboard-first Search Omnibar for a link/bookmark organizer. The input acts as a hybrid text-input, command line, and view-controller. It translates natural language input, implicit fuzzy text strings, and structured tokens (pills) into a unified display query.

---

## 2. Core Features & User Interactions

### 2.1 The Omnibar UI & Layout Mechanics

* **Inline Injection:** The search bar is a single structural wrapper. When a search command or filter is confirmed, it transforms into an inline visual component (a "pill" or "token") directly inside the input flow.
* **Text Wrapping & Continuation:** The active text input always sits to the immediate right of the furthest-right pill, wrapping cleanly to a new line if the omnibar fills up.
* **Keyboard Navigation Layer:**
  * **Backspace Capture:** Pressing `Backspace` when the text field is empty automatically focuses/highlights the adjacent left pill. Pressing it a second time deletes the pill.
  * **Arrow Traversal:** `ArrowLeft` and `ArrowRight` allows the user to step their cursor/focus directly out of the text field and move fluidly between the pills to view context or hit `Enter` to modify them.

### 2.2 Token Rearrangement & Priority Grouping

* **Drag-and-Drop Interaction:** All pills within the omnibar must be physically rearrangeable inline using drag-and-drop mechanics.
* **Boolean Shuffling:** The physical order of filter pills dictates their grouping behavior.
* **Multi-Sort Priority:** Users can add multiple independent sorting pills. The physical sequence from left to right establishes the multi-sort priority pipeline (Primary Sort, Secondary Sort, etc.).

### 2.3 Additive vs. Subtractive Toggling

* Every filter pill must feature a prominent, interactive prefix state modifier (e.g., a clickable icon or color-coded badge).
* **Additive (+):** Includes records matching the criteria (Green/Neutral theme).
* **Subtractive (-):** Acts as a strict negative filter, excluding all records matching the criteria (Red/Warning theme).
* Users can toggle this state instantly with a single click or a keyboard shortcut while focusing the pill.

---

## 3. The Facet Engine Matrix (Supported Data Types)

The Omnibar must listen for, parse, and handle the following structural data configurations:

### 3.1 Text Searching (Global & Localized)

* **Global Search:** Any string entered without a specific facet keyword defaults to a global text search.
* **Fuzzy vs. Exact Matching:** Standard typing uses fuzzy search algorithms across item attributes. Surrounding strings in quotes forces an exact phrase match constraint.
* **Targeted Text Fields:** Dedicated facet triggers allow constraining text queries directly to specific fields: Title, URL, Domain, Tags, and Notes.

### 3.2 Date Filtering (Natural Language Processing)

* **Triggers:** Listens for keywords like `added`, `visited`, or `modified`.
* **Natural Language Processing:** The engine must actively interpret plain English expressions following the keyword and programmatically calculate the deterministic timestamp or range boundaries.

### 3.3 Numeric Ranges & Counts

* **Triggers:** Listens for keywords like `visit count` or `views`.
* **Range Parsing:** Must capture numeric integers alongside standard operators, evaluating inputs like `5+`, `>10`, `<100`, or explicit boundaries like `10-20`.

### 3.4 Customization-Mapped Rating Facet

* **Internal Source of Truth:** Internally, all link ratings are evaluated on a strict linear scale of integers ranging from `-100 to 100`.
* **User-Facing Interfacing:** The user can customize *how* this facet maps to their layout. The system must support the following UI rendering configurations dynamically, parsing user input and translating it back to the underlying score:
  * **5-Star Scale:** Maps 1 star -> -100, 5 stars -> 100.
  * **10-Star Scale:** Linear mapping across 10 steps.
  * **Binary (Thumbs Up / Thumbs Down):** Thumbs Down -> -100, Thumbs Up -> 100.
  * **Raw Range:** Direct user manipulation of numbers between -100 and 100.

---

## 4. Layout & View Setting Facets

Typing layouts or view settings instantly strips the keyword from the text buffer and updates the global application UI state. These settings are represented visually within a specialized section of the Omnibar.

* **Layout Configurations:**
  * `list view` / `grid view` -> Toggles default presentation formats.
  * `youtube view` -> Dynamically reformats items containing relevant links into a streaming media playlist style wrapper.
  * `twitter view` / `x view` -> Formats appropriate data into a native-feeling embed timeline layout.

* **Favicon Sizing Controls:**
  * Listens for commands or variables identifying favicon density adjustments: `sm` (Small), `md` (Medium), or `lg` (Large).

---

## 5. Comprehensive Examples Catalog

Use these explicit interaction patterns to test and validate parser behavior.

### 5.1 Filters & NLP Examples

* **Plain English Date Parsing:**
  * *Input:* `added in the past month`
  * *Result:* Creates a pill `[Date Added: Last 30 Days]`.

* **Targeted Attribute Search:**
  * *Input:* `domain:github.com` or `tag:development`
  * *Result:* Constraints search scope strictly to the requested attribute fields.

* **Multi-Value Target Search:**
  * *Input:* `notes:api integration`
  * *Result:* Searches specifically within user-attached notes fields.

* **Numeric Range Evaluation:**
  * *Input:* `visit count: 5+` or `views: >10`
  * *Result:* Generates numeric value logic parsing higher bounds.

### 5.2 Additive vs. Subtractive Examples

* **Exclusionary Filtering:**
  * *Interaction:* User adds `tag:work` and clicks the `+` prefix icon. It flips to `-` (red).
  * *Result:* Appends a logical `NOT` constraint, hiding all items tagged with "work".

### 5.3 Sorting & Multi-Sort Priority Examples

* **Interactive Direction Toggle:**
  * *Input:* `sort by date`
  * *Result:* Instantly creates a pill `[Sort: Date ↓]`. Clicking the icon flips it to `[Sort: Date ↑]` to switch between descending and ascending order.

* **Multi-Sort Pipeline:**
  * *Layout Example:* `[Sort: Rating (Desc)]` `[Sort: Date Added (Asc)]`
  * *Result:* Orders links by highest rating first. If ratings match, it orders those sub-results chronologically by oldest first.

### 5.4 Display, View, and Sizing Settings Examples

* **Layout Shifts:**
  * *Input:* `grid view` -> Triggers app layout transition to grid cards.
  * *Input:* `youtube view` -> Formats appropriate data into a video/playlist media layout.
  * *Input:* `x view` or `twitter view` -> Converts matching feed into full embed social timelines.

* **Favicon Density Scale:**
  * *Input:* `favicon size lg` or a size selection dropdown inside a `[Favicon: MD]` setting pill.
  * *Result:* Updates UI asset footprint dimensions (`sm` / `md` / `lg`) globally.
