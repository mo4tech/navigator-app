# Arabic localisation and UI fixes

This change makes the driver app fully Arabic and fixes a set of UI bugs found
while testing it on a real device.

The app is locked to Arabic (`LanguageContext` forces `locale = 'ar'`), but a
large part of the interface was still showing English. This documents what was
wrong, what changed, and how to keep it from drifting back.

---

## 1. Why English was still showing

The translation files were **not** the problem. `translations/en.json` and
`translations/ar.json` both already had all 187 keys, with no gaps between them.

The English came from four separate causes:

### 1.1 Hardcoded strings

Most of it was literal English in JSX that never went through `translate()` —
button labels, placeholders, empty states and `Alert.alert()` copy. These were
invisible to the translation files because they were never keys in the first
place.

### 1.2 The locale was applied one render too late

`LanguageContext.tsx` set the locale inside an effect:

```js
useEffect(() => {
    I18n.locale = 'ar';
}, []);
```

Effects run *after* the first render, so everything translated during that first
paint fell back to English, and anything translated at module load stayed
English permanently. The assignment now happens at module scope, next to
`I18n.translations`, and the effect only re-asserts it.

### 1.3 Every date went through the English locale

`date-fns` `format()` defaults to English. That produced `Dec 8, 2026`,
`Tuesday` and `29 Nov` throughout the app, including inside otherwise-Arabic
sentences — the orders header read **"طلبات Tuesday"**.

Rather than thread a locale through every call site, the default is now set once:

```js
import { setDefaultOptions } from 'date-fns';
import { ar as arDateLocale } from 'date-fns/locale';

setDefaultOptions({ locale: arDateLocale });
```

This covers every `format()` call in the app.

### 1.4 Status badges rendered the raw API value

`Badge` displayed `titleize(status)`, so the backend's `order_delivered` was
shown to the driver as **"Order Delivered"**.

`translateStatus()` in `src/utils/format.js` now maps the value to a display
string and **falls back to the old `titleize()` behaviour** for anything it
doesn't recognise:

```js
export function translateStatus(status) {
    const key = status.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const translated = t(`orderStatuses.${key}`);
    if (!translated || translated.includes('missing')) {
        return titleize(status);
    }
    return translated;
}
```

> **The raw value is never translated in place.** Status, issue type, priority
> and fuel-report values are what the backend stores and expects back, so only
> the *display* is localised. `src/constants/Enums.ts` is untouched.

---

## 2. Translation files

| | before | after |
|---|---|---|
| keys per file | 187 | 379 |
| sections | 22 | 44 |

Both files stay in exact parity — 379 keys each, no gaps in either direction.

New sections: `units`, `NewOrderAlert`, `AdhocOrderCard`, `ShiftToggleButton`,
`OrderWaypointList`, `OrderTotal`, `OrderDocumentFiles`, `OrderPayloadEntities`,
`OrderProofOfDelivery`, `OrderActivitySelect`, `CameraCapture`, `Comment`,
`ChatParticipantsScreen`, `QrCodeScanner`, `FuelReportForm`, `IssueForm`,
`EditLocationScreen`, `CreateAccountScreen`, `FuelReportScreen`, `IssueScreen`,
`EntityScreen`, `ProofOfDeliveryScreen`.

`orderStatuses` was also widened from 7 to ~45 entries so it covers order
statuses, issue types, priorities and fuel-report statuses.

### Units and relative time

`formatMeters`, `formatDuration` and `formatWhatsAppTimestamp` in
`src/utils/format.js` used to emit English literals (`km`, `meters`, `3h 20m`,
`Just now`, `Yesterday`, `5 minutes ago`). They now read from the `units`
section, so the orders header renders:

```
13.7 كم • 16 د 26 ث • 2 محطات متبقية • 1 طلب
```

`format.js` imports `I18n` directly rather than `./localize`, because
`localize` reaches back into `utils/index`, which imports `format` — going
through it would close an import cycle.

---

## 3. Bug fixes

### 3.1 Dashboard counters were always zero

`src/components/OdometerNumber.tsx`

```js
// before
value = value ? 0 : value;   // every non-zero value became 0
// after
value = value < 0 ? 0 : value;
```

The comment said "No negative numbers" but the condition was inverted, so the
component clamped *every* non-zero value to zero. Both dashboard tiles —
"الطلبات النشطة" and "السرعة" — were permanently stuck at 0.

This was masked for a long time because the orders tab badge reads the same
`allActiveOrders.length` and was correct, so the two simply disagreed. The badge
was right; the dashboard was wrong.

### 3.2 Start time showed a dash whenever it existed

`src/screens/OrderScreen.tsx`

```js
// before
value={trackerData.start_time ? '-' : trackerData.start_time}
```

Same inverted-ternary shape as above: a dash when a start time was present, and
blank when it was not — exactly backwards. It now formats the timestamp, and
falls back to `-`.

A grep for this pattern across `src/` found no other instances.

### 3.3 ECT came pre-formatted in English

The tracker endpoint returns both:

```json
"estimated_completion_time": "2026-12-08T16:49:08.583346Z",
"estimated_completion_time_formatted": "Dec 8th, 2026 16:49"
```

The screen used the server's formatted string. It now formats the raw ISO value
locally and only falls back to the server string if the raw field is absent.

### 3.4 Truncated buttons

The new-order sheet gave its two buttons unequal columns (`flex: 1` against
`flex: 1.4`) with text that could not shrink, so the narrower label clipped to
**"Dismi…"**. The order screen had the same problem when three actions shared a
row (**"قبول…"**, **"رفض…"**).

Fixed with equal `flex: 1` / `flexBasis: 0` / `minWidth: 0` columns, and
`numberOfLines={1} adjustsFontSizeToFit flexShrink={1}` on the label.

### 3.5 Tracking numbers broke mid-word

A tracking number has no spaces, so `BOT1383637226EGYPT` wrapped onto a second
line as `BOT1383637226EGYP` / `T` and collided with the status badge. Affected
both the nearby card and the order screen header. Now single-line with
`ellipsizeMode='middle'` → `BOT138…6EGYPT`, and the badge no longer shrinks.

### 3.6 Unknown heading rendered as `-1`

The geolocation API reports `-1` for a heading it doesn't know; the dashboard
printed it verbatim. It now shows `—`, and coordinates are rounded (5 decimals
for lat/long, 1 for heading and altitude) instead of printing all 7 digits.

### 3.7 `letterSpacing` on Arabic labels

`letterSpacing` breaks the cursive joins between Arabic glyphs on Android. It
was removed from the new-order sheet's labels, along with `textTransform:
'uppercase'`, which does nothing for Arabic and only shouted at Latin data.

---

## 4. The "رفض الطلب" (dismiss) buttons

There were three dismiss buttons in the app. None of them talked to the server:

| Where | What it did | Server call |
|---|---|---|
| Nearby ad-hoc card | added the order id to an in-memory list so the card hid | none |
| Order detail screen | the same, then navigated back | none |
| New-order alert sheet | removed the order from the local alert queue | none |

The list backing the first two was a plain `useState([])` in
`OrderManagerContext` — not persisted — so a "rejected" offer reappeared as soon
as the driver restarted the app. Dispatch was never told anything.

Translated literally, `Dismiss Order` became **رفض الطلب** ("reject the order"),
which told the driver they had turned work down when all that happened was a
card got hidden on their own phone.

**What changed:**

- **Nearby card** — the dismiss button was replaced with **عرض التفاصيل**
  ("View Details"), which opens the order.
- **Order detail screen** — the dismiss button was removed. The screen now
  offers only قبول الطلب and تحديث النشاط.
- **New-order alert sheet** — relabelled **إغلاق** ("Close") with a neutral
  style and an × icon. The button has to stay, since it is the only way to
  dismiss the sheet, but it no longer reads as refusing the order.

### This never affected dispatched orders

The ad-hoc card and its buttons only ever rendered for orders matching:

```js
const isAdhocOrder = order.getAttribute('adhoc') === true
    && order.getAttribute('driver_assigned') === null;
```

Nearby orders are fetched with `unassigned: 1, adhoc: 1`. An order assigned to a
driver from Fleetbase has `driver_assigned` set, so it has always shown the
normal order card with بدء الطلب / تحديث النشاط and no dismiss option.

> `dismissedOrders` still exists in `OrderManagerContext`, and
> `DriverOrderManagementScreen` still filters on it, but nothing writes to it
> any more. It is inert and was left in place rather than modifying the shared
> context.

---

## 5. Adding a new string

1. Add the key to **both** `translations/en.json` and `translations/ar.json`.
   They must stay in parity.
2. Use it: `import { translate } from '../utils/localize';` then
   `translate('Section.key')`.
3. In a JSX attribute, remember the braces —
   `placeholder={translate('common.x')}`, not `placeholder=translate(...)`.
4. Never translate a value that is sent back to the API. Localise the display
   only, the way `translateStatus()` does.

### Checking for drift

Every `translate()` key in the source resolves in both files. To re-check:

```bash
node -e "
const fs=require('fs'),path=require('path');
const en=require('./translations/en.json'),ar=require('./translations/ar.json');
const flat=(o,p='')=>Object.entries(o).flatMap(([k,v])=>typeof v==='object'&&v?flat(v,p+k+'.'):[[p+k,v]]);
const E=new Set(Object.keys(Object.fromEntries(flat(en))));
const A=new Set(Object.keys(Object.fromEntries(flat(ar))));
const files=[];
(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);
 if(e.isDirectory()){if(!/node_modules|legacy/.test(e.name))w(p)}
 else if(/\.(tsx|ts|js)\$/.test(e.name))files.push(p)}})('src');
const bad=[];
for(const f of files)for(const m of fs.readFileSync(f,'utf8').matchAll(/translate\(\s*'([^']+)'/g)){
  const k=m[1]; if(k.includes('\${'))continue;
  if(!E.has(k)||!A.has(k))bad.push(f+' -> '+k);
}
console.log(bad.length?'BROKEN:\n'+bad.join('\n'):'OK - all keys resolve ('+E.size+'/'+A.size+')');
"
```

---

## 6. Building and verifying

`tsc --noEmit` is **not** a usable gate on this repo — it reports a large
pre-existing error baseline in files untouched by this change (missing
`esModuleInterop`, undeclared names such as `isObject` in
`BottomSheetSelect.tsx`, and so on). Filter to parse-level errors only:

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "error TS1(003|005|109|128|145|381|382)"
```

The real compile check is the bundler:

```bash
npx react-native bundle --platform android --dev false --entry-file index.js \
  --bundle-output android/app/src/main/assets/index.android.bundle \
  --assets-dest android/app/src/main/res
```

Then build and install:

```bash
rm -rf android/app/build/intermediates/assets/debug android/app/build/intermediates/merged_assets
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Two traps worth knowing:

- **Clear the asset intermediates.** Gradle's `mergeDebugAssets` will happily
  package a stale `index.android.bundle` otherwise, and the build reports
  success while nothing on screen changes.
- **Read Gradle's own result, not a pipe's exit code.** `./gradlew ... | tail`
  returns `tail`'s status, which is 0 even when the build failed. Redirect to a
  log and grep for `BUILD SUCCESSFUL` / `BUILD FAILED`.

Arabic strings are `\uXXXX`-escaped inside the bundle, so a plain `grep` for
Arabic text will not find them — search for the translation **key** instead.

### Verified on device

Dashboard, orders list, nearby ad-hoc card, order detail and the order
information section were all checked on a physical device after the final
build. The `إغلاق` relabel on the new-order sheet is in the build but was not
photographed, because triggering it requires dispatching a live order.

---

## 7. Known limitations

- **RTL layout is not enabled.** `I18nManager.forceRTL` only exists in
  `src/legacy/utils/Localize.js`, which nothing imports, so the Arabic build
  runs an LTR layout. Arabic text still right-aligns within each `Text` through
  Unicode bidi, but containers, icons and navigation gestures do not flip.
  Turning it on affects every screen at once and deserves its own pass.
- **Addresses arrive upper-cased from the backend**, with doubled commas —
  `BUILDING: 28/30,, STREET NAME: ...`. There is no `textTransform` on that
  field; it is the stored data. The fix belongs upstream in the order source.
- **`src/legacy/` is dead code** (~65 English strings). Nothing outside it
  imports it, so it was left alone.
- **`InstanceLinkScreen`** placeholders stay English — they are technical
  connection settings ("Fleetbase instance", "SocketCluster host"), not
  driver-facing.
- **`FleetScreen`, `VehicleScreen`, `DriverFleetScreen`** render their own
  component name. They are unrouted stubs.
- Currency names (`src/utils/currencies.js`) and unit names
  (`src/constants/Units.ts`) are reference data and were not translated.

---

## 8. Files changed

44 files: 42 under `src/`, plus `translations/en.json` and
`translations/ar.json`.

Not included in this change:

- `android/gradle.properties` — carries machine-local JDK paths and is
  deliberately kept out of version control.
- `android/app/src/main/assets/index.android.bundle` — a build artifact. It is
  listed in `.gitignore` but is still tracked from an earlier accidental
  commit; regenerate it with the bundle command above.
- `android/app/src/main/res/drawable-*/node_modules_reactnavigation_*.png` —
  generated by `--assets-dest` during bundling.
