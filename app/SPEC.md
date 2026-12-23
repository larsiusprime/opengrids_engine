# OAK Shield: comparable-sales grids for assessors

**Status:** v0.1 draft. The shell (step 1) and its installers and bundles (step 2) are built. Step 3, the Data
wizard, is being agreed feature by feature (§5); its OAK box path (F1, F2) is built. Step 4, one parcel's grid (§6),
is built. How the code is built:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 1. Purpose

A desktop app that lets an assessor build a defensible comparable-sales grid for one parcel and **walk an appellant
through it live**: the subject, the comps, each adjustment and why, and the value they point to. It runs on the
[opengrids engine](../README.md). Download, double-click, work, as with OAK box.

**Primary user:** an assessor or appraiser at a small office, on an old Windows PC, often without admin rights, at a
table with a homeowner who is appealing.

**Success test:** that user opens a project, types an address or parcel ID, and has a grid on screen in seconds.
They can answer "why that house?" and "why that adjustment?" without leaving the app, and they can print the grid,
with photos, for the file.

**Second use (later):** grids for many parcels at once (a whole appeal docket, or a neighborhood) written to files.

## 2. Decisions

- **D1 · Primary use.** Walking one appellant through one grid, live. Batch grids come after (step 10).
- **D2 · Separate app, copied shell.** OAK Shield is its own app, not a part of OAK box. Its shell (server, window,
  menus, projects, settings, styles, components) is copied from OAK box and trimmed. A shared package may come later,
  if keeping two copies in step costs more than it saves.
- **D3 · Repository.** The app lives in `app/` of the opengrids fork and depends on the engine by path. The engine
  stays a clean Apache-2.0 library; changes worth having upstream are offered to its author.
- **D4 · Licensing.** The app's own code is MIT; the engine is Apache-2.0. Every bundled dependency is free/open
  source.
- **D5 · Data in.** First-class: OAK box projects and OpenAVMKit outputs (its cleaned sales, parcel universe,
  predictions and SHAP contributions). Also the user's own files in standard formats (CSV, Parquet, Excel): a model's
  contributions, parcels and sales, mapped to fields once (§5). No vendor-specific connectors; a county's own
  exporter targets one of these formats.
- **D6 · No OpenAVMKit at run time.** The app reads OpenAVMKit's files and never imports it, which keeps the bundle
  small and the licences apart.
- **D7 · Offline, private.** Works offline. No parcel data leaves the machine. No telemetry.
- **D8 · Settings.** Sensible defaults that give a sound grid with no choices made, plus an Advanced panel
  for the engine's settings (filters, spatial levels, ranking, adjustment fields).
- **D9 · Distribution from the start.** The same affordances as OAK box: a per-user installer for Windows (no admin
  rights), a Linux bundle, bundled CPython, a launcher, CI smoke tests on each, and releases on GitHub.
- **D10 · Platform.** Windows 10 64-bit first; Linux x86_64 supported from the same code; macOS kept possible.
- **D11 · Photos.** A comp or subject shows its photo when the project has one, with the photo's date. If there
  isn't one, it says so in a plain frame rather than leaving a gap.
- **D12 · Model groups.** A project brings in one or more model groups, each with its own model and its own grid
  rows. Finding a parcel works in one group at a time and says which; a protest list's accounts can be in any.
- **D13 · Bring your own model.** OAK Shield doesn't model, clean, enrich or estimate anything: that is what OAK box
  and OpenAVMKit are for. The user brings the model (its contributions, or later its coefficients) and says whether
  sale prices are time-adjusted. OAK box / OpenAVMKit is the easiest source, never a requirement.
- **D14 · Setup, one thing at a time.** A project's **Setup** is a checklist (model, parcels, sales, time
  adjustment, grid rows, comp rules, photos), each item with what it holds and a button that opens it in a dialog: one question,
  Back and Next. The model comes first; the rest open once it's in. With everything in, the same page is the
  project's settings. Its features are agreed one at a time, mocked first, and written in §5 before any code.
- **D16 · Buttons look like buttons.** As OAK box's style guide: raised, bevelled, Windows 2000 buttons. Nothing is
  a flat card that's clickable only by guessing.
- **D17 · Dropdowns hang from their button.** A menu or list opened from a button touches it, no gap, the button's
  edge running on along the menu's top (`components/Buttons` `MoreMenu` for ⋯).
- **D19 · Dialogs.** Every dialog is a `components/ModalWindow`, built like the main window: a thin light-oak frame,
  its brass title bar inset in the frame with as much oak above, beside and below it, and a square red ✕ at the bar's
  right that does what its Cancel or Close does. Inside the frame, the page's dark boards; on them the white sheet,
  with a dark oak edge and a soft shadow, the same gap of boards on all four sides. Under the boards, a thick board of
  the light oak right across the bottom, a dark seam along its top, holds the buttons, big. The ✕, the sheet and the
  last button share one right edge.
  The window is never taller than the screen: the title bar and the buttons stay in view, and only the sheet scrolls,
  its scroll bar inside its edge. A Setup item's dialog is always as tall as the screen allows, so it keeps its size
  whatever opens or folds inside it. The title names what's open (*Comp rules*; while walking through Setup, *Comp rules ·
  6 of 7*), so the sheet needn't.
- **D22 · Scroll bars.** Every scroll bar is Windows 2000's: raised bevelled arrows and thumb in the buttons' grey,
  on a dotted track.
- **D23 · Add on the right.** Every **+ Add …** button sits at the right, under what it adds to, its right edge in
  line with the red − buttons that take things away again (Comp rules' **Add a rule…** with the rules' −, Grid
  rows' **Add a group** with an empty group's −, **Add a protest list…** under the lists with their ⋯).
- **D18 · No extra icons.** Words only, on buttons and in menus, unless an icon is asked for. An icon stands alone
  only where there's no room for words (⌂, ⚙, ⋯).
- **D20 · Labels, not paragraphs.** Short, plain labels and headers. Anything longer goes in a tooltip on hover
  (`Tip`, `TipOn`), not in text on the page.
- **D21 · Who changes what.** The analyst sets the rules in Setup, for each model group (comp rules, field
  directions, fixed rates). The defender picks only which comps to show: swap from the reserve list, add a custom
  comp, reorder, remove. A grid changed by hand says so, and is kept per parcel. Setup is the analyst's by convention; no enforced roles.
  Built as §6 G5 and G6.
- **D15 · Trust the inputs.** No magic: the app shows every value as the model has it and adjusts every field the
  model uses. A 0 that means "unknown" in the county's files is shown as 0. Cleaning the data and presenting a sound
  model are the assessor's job (D13).

## 3. The plan

| Step | What | State |
|---|---|---|
| 0 | Groundwork: these documents, the repository layout, the engine's tests passing on pandas 3 | done |
| 1 | The copied shell opens a window: projects, settings, menus, self-test | done |
| 2 | Distribution: bundled Python, launcher, Windows installer, Linux bundle, CI smoke tests, releases | done |
| 3 | Data in: the Data wizard (§5), feature by feature. The OAK box path (F1, F2) is built; own files (F3 to F6) next | in part |
| 4 | One parcel's grid (§6): find the subject, run the engine, show the grid; group its rows | done |
| 5 | Presentation view: walk-through, swap or pin comps, overrides, photos | in part: Present, swap, custom comp (G5) |
| 6 | Map of the subject and comps | |
| 7 | Save a case; print or PDF the grid with photos | |
| 8 | The Advanced panel | in part: comp rules and field rules (G6) |
| 9 | Deeper OAK box / OpenAVMKit integration | |
| 10 | Batch grids | |

## 4. Open items

- **Try on a parcel.** Comp rules could show what they'd give on a sample of parcels before they're kept (how often
  the search widens, how many sales pass). Not built: for now, change a rule and open a grid.
- **Rules the engine can say but the dialog can't yet:** fixed conditions (*sold in 2024 or later*, *land class is
  SFR*), ranking by weighted similarity, and a fixed rate for one kind of a coded field (*pool: yes*).
- **Sales per field.** The search widens until it has 2 sales per field the model adjusts (the engine's default), as
  well as "widen below". With 47 fields that's 94 or more, so in the test county most searches widen to their limits
  and past the neighborhood. Whether the default should be lower is for the analyst; it's in the dialog's Settings.
- **Cost of sale.** Tabled.

- **Choosing comps.** Ranking by smallest total adjustment (the fallback when there's no model value for the subject,
  F3c) can choose a comp priced far from the subject. Whether
  the default ranking needs a price or similarity guard is an engine question (step 4).
- **Photo dates (D11).** Photos are matched by file name; their dates aren't read yet. A photo's date, from its file
  or a list beside it, comes with the presentation view (step 5).
- **Earlier sales.** A parcel file's last-sale columns (F5) lose a parcel's earlier sales. Whether to keep them, to
  show a parcel's sale history later, is undecided.
- **Currency.** Grids show dollars; a project has no currency of its own yet.

## 5. Data in: Setup, feature by feature

Agreed one small feature at a time (D14). Mockups of each are kept with the pull request that builds it.

**Items:** 1 Model · 2 Parcels · 3 Sales · 4 Time adjustment · 5 Grid rows (G4, §6) · 6 Photos (optional). Each row
of the checklist has, from the left, a button, its mark (✓ done, ! to look at, its number if not yet), its name and
what it holds in a line. Setting a project up (**Set up ›**, the next to do, in blue; or anything before it's ready),
each item opens in a dialog with Back and **Next: …** to the next item; the last says **Done**. On a project that's
set up, the button is **› Change…**, or **› Look…** for what comes from the project: it unfolds the item in place,
under its row, its chevron turning; one item is open at a time, and pressing it again folds it. Unfolded, an item has
only its own buttons (Back to the defaults), no Close. With an OAK box project, Parcels, Sales and
Time adjustment fill themselves: the user reads each and presses Next. (Until 2026-12 this was a wizard with an
Overview and a Review page; the checklist replaced both.)

**Later, not in these features:** a regression's coefficient table as a model (its own screen: each term's column,
its transform, linear or log); a monthly time index from a file.

### F1. Model
- A new project opens on Setup, its title *Set up this project*, Model's **Set up ›** first.
- **Model** asks one question, *Where is your model?*, as three choices, each its name only: **An OAK box project or
  OpenAVMKit locality** (a folder whose models have been run; it brings parcels, sales, addresses and time
  adjustment with it), **A contributions file** (F3) and **A regression's coefficients** (both disabled until built).
- **A folder chosen:** a table of its model groups, each with its parcels and sales, a tick, and a dropdown of its
  usable models (the ensemble first and suggested). Models without contributions for their sales aren't listed; a
  group with none says so. No notes under the choices. **Bring in and go on ›** takes a snapshot per ticked group
  (below); choosing again replaces the set.
- **The snapshot.** Bringing a model in copies into the project, per group, what grids need: its sales and
  contributions, the model group's parcels with the model's values, its feature tables and what the cleaned files add (neighborhood,
  address). A grid argued over months says the same thing if the model is run again.

### F2. Parcels, from OAK box
- **Addresses in the project** (the usual case): nothing to decide. The page says what came in, each with a sample
  or count: parcels, street address, location, neighborhood, assessed value, and the model's characteristics.
- **No addresses** (e.g. the test county): the project is first searched for an address column under another name.
  Failing that, a warning ("a subject can be found only by its parcel ID, and grids show none") and **Add addresses
  from a file…**: a parcel file (CSV, Parquet, GeoParquet or Excel). Only the address is taken from it; nothing else
  in it is used or kept. **Skip: no addresses** is allowed.
- **An address file picked:** two columns, each guessed and shown with its evidence. The parcel ID is the column
  that finds the most of the model's parcels (a number matches with or without leading zeros: `0030` = `30` =
  `30.0`); the address is the column that reads like a street address, never a mailing address.
- **Brought in:** how many parcels have an address; the rest can be found by parcel ID only, with **See which**.
  Missing addresses never stop grids.

### F3. A contributions file
Two parts under Model: **The contributions**, then **Each parcel's value**.
- **The contributions:** one row per sale, the dollars each characteristic adds. Its columns are guessed, each shown
  with its evidence: parcel ID; sale ID (one row per sale); base value (the same on every row); model value (what
  the rest add up to). Every other number column is a characteristic; columns that plainly aren't (`check_delta`,
  a ratio) are left out, and the user can change that.
- **The engine's check runs on it.** Contributions that don't add up to the model value are a **warning, never a
  stop**: how many sales, by how much at most, and that each grid says so. Real errors (duplicate sale IDs, missing
  values) block Next.
- **Each parcel's value:** a subject isn't a sale, so the file has no model value for it, and comps are picked
  closest in price to it. One question: **In a file of my model's values** (parcel ID and value) · **In my parcel
  file** (the column is picked under Parcels) · **I don't have it** (allowed for now: comps are then picked by the
  smallest total adjustment).

### F4. Parcels, from a file
After a contributions file (F3). Four parts, each a page of its own:
- **The file:** one row per parcel, usually the CAMA system's parcel export. Its parcel ID is the column that finds
  the most of the model's sales' parcels, and says how many; its street address as in F2.
- **Model group:** the column, then which groups (D12). Checked: the model's sales should all be in
  it, and the page says how many are.
- **Characteristics:** not chosen: the model already names them. Each is matched to a column by name, and says how
  full it is; any not found gets a dropdown, and Next waits for it. The model-value column is asked here only if F3
  said it's in the parcel file.
- **More (optional):** neighborhood (comps are looked for there first), location (distance and the map) and assessed
  value (shown beside the grid's value). Each is guessed or none; none of them stops grids.

### F5. Sales, from a file
- **Where are your sales?** **In a sales file** or **In my parcel file** (each parcel's last sale: its date and price
  columns). There is no "valid sale" question: the model's sales are the sales, and any others are ignored.
- **A sales file:** sale ID (found by how many of the model's sales it finds), sale date and sale price, each with
  its evidence.
- **In the parcel file:** each parcel's last sale is matched to the model's sales by parcel ID. A parcel that sold
  more than once loses its earlier sales, and the page says how many. (Keeping them for showing later is an open
  item.)
- **Characteristics at the time of sale** come from the parcel file unless the sales file has its own.

### F6. Time adjustment
Asked, never estimated (D13). With OAK box it comes from the project: nothing to do.
- **Are your sale prices adjusted for time?** **Yes, in a column** (a time-adjusted price for each sale, from the
  sales or the parcel file) or **No: use prices as sold**, which every grid then says.
- **A column chosen** is checked for sense and the page says how: how far above the price it is, and that older sales
  are adjusted more than newer ones. A column that fails is a warning, not a stop.

### F7. Photos, and what to know
- **Photos (optional):** a folder of photos named by parcel ID, as built: they stay where they are, and the page says
  how many parcels and sales have one. Skipping is the default.
- **Under the checklist:** the engine's warnings (contributions that don't add up, parcels without an address),
  never blocking, per model group. **Find a parcel ›** leads to the project's home; it's off only while the engine
  finds a problem that stops grids.

### Built so far
- **F1 and F2**, with an OAK box project: Model (the contributions and coefficients cards
  shown disabled until F3), the parcel universe with an address column found in the project or an address file, Skip,
  and See which. The sales record and the time adjustment come from the project and say so. Photos (a folder named
  by parcel key, left where it is) and the notes under the checklist are as in F7, without warnings for
  contributions.
- **Next:** F3 to F6, the user's own files.

## 6. One parcel's grid

Mocked from a real grid (a parcel in the test county), then agreed. Every value is as the model has it (D15).

### G0. The projects page
Two oak boards at the top, each holding a white card: **New project** with a blue **Create**, and **Import existing**
with **Load…**: the window's file dialog, to pick a project's `oakshield.json` from elsewhere (say a colleague's on a
shared drive); the project opens where it is. Nobody types a path, here or anywhere: in a plain browser, without the
window's dialogs, the buttons that choose files are off and say why. Under them,
on oak, the **Projects**: each its name, *N protest lists · M accounts* (or *No protest lists yet*), the day it was
last opened (or made) and **Open**; a **⋯** button's menu holds Show in folder and Delete. The most recently opened first.
With more than ten, a box filters them by name.

### G1. In a project
The lid says where you are: ⌂ (all projects) and ⚙ at its left, the plate with the project's name (and the protest
list open), and **Setup** and **Present** at its right. No tabs. Each view has its own address, so Back works:
- **Home.** With protest lists, the lists (§7). Without, the big question **Which parcel?** (G2), with a **Model
  group** dropdown when there are several, the parcels opened lately on this computer (with **Clear**), and **Add a
  protest list…**. Lists are optional.
- **A parcel's grid** (G3), with an **Any parcel** box over it to open another.
- **Setup** (D14, §5). A project without a model opens there.
- **Present:** the grid open, alone across the window in larger type, parcel IDs shown, the bottom line (below) pinned
  along the bottom. **Esc** (or its button) leaves. Off until a parcel's grid is open.

### G2. Find a parcel
One box: *Type an address or parcel ID* (a parcel ID only when the project has no addresses). Matches show as it's
typed, the likeliest first: a parcel ID that is what's typed (with or without leading zeros), IDs that start with
it, addresses that start with it, then addresses holding every word typed. Each shows its address, parcel ID,
neighborhood and model value; the first 8 are listed and the page says how many match. Enter opens the first.

### G3. The grid
- **Its title:** the subject's address, parcel ID and neighborhood (*101 Drake Ct #1018 · neighborhood 1001*); the
  **Any parcel** box and **Rows…** (Setup's Grid rows, G4).
- **Columns:** the subject, then the engine's comps (4 by default), newest sale first, all one width (the names'
  column as wide as it needs; however many comps, they share the width, a long address wrapping under its name,
  and the grid scrolls sideways only when each would be under 8rem). Each headed *Subject* or *Comp 1…*, its address and parcel ID, above its photo filling the column (or a plain "No photo" frame, D11; a click shows
  the photo bigger, in a dialog). The subject's column is pale yellow, with its own darker
  stripes and a thin gold line round it from its name to the adjusted price.
- **Rows:** distance; sale date (*Sale date*); sale price; then, when the project's prices are adjusted for time, the time
  adjustment and the time-adjusted price (when they aren't, a line under the grid says so). Then each group of fields (a categorical field, such as a census block group or zoning, shows its code as text, never as a number)
  (G4): a field shows the subject's value and each comp's on one line, and the comps' adjustments, in dollars
  (*+$1,692*, so they aren't read as the field's units), on an **Adjustment** line under it; the two lines share one
  stripe, so they read as one. The field's square › button hides and shows its adjustment line (shown at first); a
  field no comp is adjusted for has no adjustment line and no button. A group set to *one row each* opens field by
  field, and its › button folds it to one line of the fields' summed adjustments; a group set to *one row, summed*
  is always that one line. Each group starts with its name on a heading line in a deeper blue, and has one black
  outline round its heading and its lines; the groups follow on without a gap. Then the net adjustment and the bottom line.
- **As it scrolls:** the grid scrolls in its own box. The names row and the lines down to the time-adjusted price
  stay at its top (the photos scroll away), the net adjustment and the bottom line at its foot.
- **The bottom line:** *Adjusted price and the model value*: the subject's column holds the model value, and under each
  comp's adjusted price is how far it is from it (*−1.8% vs model*, green above, red below). Then *The comps' range
  and the model value*: the subject's column gives the range (lowest – highest) and whether the model value is inside,
  below or above it; across the comps, the range drawn to scale, each comp a numbered dot (a custom comp's green)
  with its price, the median dashed, the model value a gold diamond. The app doesn't pick one value from them.
- **On hover (D20):** the neighborhood in the title says how the comps were found (how many sales passed the rules,
  how many the search wanted, and how far each rule widened). A field's name says its rate and where it came from:
  the model, a fixed rate, or set to $0 for going against its direction (shown in italics).

### G5. Preparing a grid by hand (D21)
The defender changes which comps a grid shows, never the rules.
- **Each comp's ⋯:** Swap…, Move left, Move right, Remove (undone from the toast). **Swap…** lists the reserve list
  behind the grid (25 by default, ranked by the rules: price, net adjustment as a share of it, distance; one over the
  cap is marked) with **Use** on each not in the grid.
- **Custom comp…** (beside Rows…): type a parcel ID or address; each sale found shows its date, price, distance and,
  as warning tags, where it falls outside the comp rules (*Living area −62%*, *Other neighborhood*). **Add** puts it
  in the grid beside the others, numbered on with a green asterisk (*Comp 5\**, explained on hover), in a pale green column, its dot on the range green, adjusted the same way as every comp.
- **Add a field…** (beside Custom comp…): the fields in the data the model doesn't use (facts about a property, never
  the sale itself, ids, values or the model's own numbers; and only ones that vary among the sales). One added is
  adjusted for in this grid only, its rate fitted to the sales holding the model's other fields fixed (the engine's
  FWL), under its own heading, *Added to this grid*, tagged **added**. The comps stay the same. The dialog lists the
  ones added first, each with **Take out**; adding and taking out can be undone from the toast. Kept per parcel with
  the comps (Reset of the comps leaves it). For "you didn't account for bedrooms" at a hearing.
- **Marked:** a comp swapped in by hand is tagged **hand**; under the title, *Edited: 2 of 5 by hand*, who chose
  which on hover, and **Reset** (back to the rules' comps, undone from the toast). Present shows the same tags and
  column, without the menus.
- **Kept per parcel** (`data/prep/<group>/<key>.json`), so the grid reopens the same way at the hearing; an account
  in a protest list so prepared is tagged **edited**.

### G6. Comp rules and field rules (Setup, per model group, D21)
- **Comp rules,** two tables, **Match criteria** and **Settings** (both open), each under a tinted bar with a
  chevron button that folds it away, as Grid rows' groups (one `FoldBar`); lined up and centred:
  - **Match criteria:** *Field · Start · Widen to*. *Same area* (a spatial level, or off) and *Distance*, *Living
    area*, *Year built*, each with where it starts and how far it may **widen to** (a limit, never passed; widening
    to the start holds it). **Add a rule…** under the table at the right (D23), on any field in both the sales and the parcels: within
    a percent, within so much, or the same. A rule's ↑ ↓ are in a column of their own at the table's left edge, its red − in one at the right; both
    columns are inside the table's box, each button square.
  - **Order matters:** short of sales, the bottom rule widens step by step all the way to its limit (an area
    widening to anywhere is then dropped), then the rule above it, and so on. The top rule is held longest. The order
    is saved with the rules.
  - **Settings:** *Widen below*, *Sales per field*, *Comps shown*, *Rank by* (smallest adjustment, closest to model
    value), *Net adjustment cap*, *Reserve list*, *Prefer bracketing*, *Shrink weak rates*.
  - Every label has a (?) before it; the whole label cell shows its tip. **Back to the defaults** is at the foot,
    left, undone from the toast. The defaults are the engine's (one level up and then anywhere; 1 mi to 5; living
    area 20% to 40%; year built 5 to 10).
- **Field rules,** on Grid rows: each numeric field's **Direction** (either, more is better, less is better: an
  adjustment against it is $0) and **Fixed rate** (dollars per unit in place of the model's).

### G4. How the rows are grouped
Every field the model uses gets an adjustment, so every one is in the grid (47 in the test county). The user groups
them in Setup's **Grid rows** item, per model group; the app only suggests.
- **The suggestion,** from the fields' names: **House and lot** (one row each) and **Location and surroundings**
  (spatial lags, proximities, census, elevation, slope, coordinates, lot geometry: one row, summed): where a
  project starts, and from then on it's the user's, as it is (no way back to the suggestion). Suggested names, field names and model names come from the wording catalog, so a saved group
  whose name is still the suggested one keeps no name of its own and follows the catalog.
- **A group** has a name, shows its fields **one row each** or as **one row, summed** (it opens to show each field,
  the largest adjustment first), and its fields. Each field has a **Move to** dropdown; **Add a group**; an empty
  group can be removed. Every change saves at once.
- **On the page,** each group is a tinted bar over a table in Comp rules' style (Field, Group, Direction, Fixed
  rate). The bar holds a chevron button that folds the table away (groups start folded, and stay as they are while
  things change), the group's name with a pencil (✏️) that turns it into a box to type in (Enter keeps, Escape
  doesn't), and the one-row-each switch.
- **Kept in step with the model:** a field the model no longer has is dropped; a new one goes where the suggestion
  puts it. No field is ever left out of the grid.

## 7. Protest lists

In Texas an agent can protest hundreds or thousands of accounts at once; a list keeps them together. A list is a file
of account IDs (CSV or Excel) from the agent's filing or the county's protest system. There is no status to track
(heard, settled…) yet: we wait for feedback.
- **Adding one:** **Add a protest list…**, choose the file. The column whose IDs match the most parcels (in any model
  group, `0030` matching `30`) is chosen; the user can pick another. It says how many match, and the list's name
  starts as the file's. The file's order is kept, repeats dropped; IDs that aren't parcels are kept aside and shown.
- **The lists:** each its name, its file, how many accounts, the day added and **Open ›**; **⋯** holds Rename… and
  Remove (undone from the toast). An account can be in several lists. **Any parcel** finds one outside them.
- **A list open:** its accounts down the left (address and ID), filtered by what's typed; the chosen account's grid
  on the right with **Any parcel** and **Rows…**. Each account's grid is in its own model group.

### Later
"New project from this one" (its setup copied), and copying photos into the project so its folder works on another
computer, were offered with the redesign and are still to do. Swapping or pinning comps, overrides, and a walk-through are the presentation view (step 5); the map is step 6;
printing step 7; the engine's settings (how many comps, filters, ranking) are the Advanced panel (step 8).

