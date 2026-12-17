# SmartStock voice app (Apple-style prototype)

A voice-first UI that is drawn once and shared by every page.

```
src/smartstock/
  engine.js         data, state, voice parser, approvals, dock, Dynamic Island (shared by all pages)
  voice.css         all styles, every rule scoped under #ss-root (cannot affect other pages)
  markup.js         static shell markup (header, stage, island, dock, login)
  useVoicePage.js   hook used by the page files, builds the UI once and switches scene
  scenes/           one file per page, picked up automatically (import.meta.glob)
src/pages/*.jsx  one tiny page per route, same pattern as the other pages
```

| Route | Page file | Scene file |
|---|---|---|
| `/login` | `Login.jsx` | (login overlay is in the engine): one form, the role comes from the account. Accounts `owner` / `owner`, `admin` / `admin` and `staff` / `staff` have a fixed role. `demo` / `demo` is presentation mode: it shows the Owner/Admin/Staff switch and the 1-minute demo, which no other account sees |
| `/` | `Home.jsx` | `scenes/home.js` |
| `/analytics` | `Analytics.jsx` | `scenes/analytics.js` (owner only) |
| `/stock` | `Stock.jsx` | `scenes/stock.js` |
| `/watch` | `Watch.jsx` | `scenes/watch.js` (owner and admin; webcam only for now) |
| `/cost` | `Cost.jsx` | `scenes/cost.js` |
| `/fresh` | `Fresh.jsx` | `scenes/fresh.js` |
| `/approvals` | `Approvals.jsx` | `scenes/ops.js` |
| `/people` | `People.jsx` | `scenes/people.js` |
| `/rules` | `Rules.jsx` | `scenes/rules.js` |

Each page branch only adds its own page file and scene file. A page whose scene file is missing shows a "Not available yet" card.

A scene file exports `function (api)` and returns `{ sceneName: () => htmlString }`. `api` gives it the shared helpers (`S` state, `L(en, ms)` for English/Malay, `P` products, `rm`, `eta`, ...).
Voice works with the Web Speech API (Chrome or Edge, https or localhost). All data is sample data.

## Phone, tablet and desktop

One codebase, no separate mobile site. The browser picks the layout from the screen width (CSS media queries in `voice.css`, bottom of the file):

| Device | Width | What changes |
|---|---|---|
| Phone | up to 640px | Full-width dock that scrolls sideways (mic orb always visible), item sheet fills the screen, one-column widgets |
| Tablet | 641px to 1024px | 2 and 3 column home widgets, floating dock like desktop |
| Desktop | 1025px and up | Original layout, unchanged |

Touch is detected separately from width: `(hover: none)` turns off hover and 3D tilt effects, `(pointer: coarse)` makes buttons bigger. `#ss-root` gets a `data-device` attribute (`phone`, `tablet` or `desktop`) that follows the screen size, and the keyboard height is exposed as `--kb` so the typing box and login form stay above the phone keyboard.

## Roles: two product layers

| Role | Layer | Home screen | Can open |
|---|---|---|---|
| Owner (`owner`) | Intelligence | Analytics page (interactive charts) and the Business Pulse home | everything, including Cost and Rules |
| Admin (`admin`) | Operational | The same Business Pulse home, with operations KPIs (tasks, deliveries, approvals, items to reorder) and no prices unless the owner allows it | Stock, Fresh, Approve, People. Cost only if the owner turns on "Admins can see costs and stock value" in Rules |
| Staff (`staff`) | Operational | Voice tiles and today's tasks | Stock, Fresh |

Permissions live in one place in `engine.js` (`ALLOW`, `isMgr()`, `canFin()`, `allowed()`), used by the dock, voice commands, URL access and the cost/value fields. Actual figures and estimates are labelled differently ("actual" vs "Estimate"). This is client-side only: real enforcement must be Supabase Auth plus a role column and Row Level Security.

## Business Pulse (owner and admin home)

`scenes/home.js` (`homePulse`) draws it, `engine.js` (search "Business Pulse") handles the clicks. A live stock-room map (each tile fills with the stock left), a health score with a hatched "if you act" gain, one story per item, a runway bar with the supplier delivery time, and a time slider (or Play) that shows the next 7 days. Order and Use first are real: Order creates a purchase order in Order tracking, Use first adds a task for the team. The page is patched in place (a small DOM morph) so tiles, gauge and bars animate instead of redrawing. Supplier lead times are in `LEAD` (backend: `suppliers.lead_time_days`).
