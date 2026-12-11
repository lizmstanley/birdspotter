---
name: circle-maps-from-images
description: Turn scanned or photographed CBC area maps (a street map with the boundary drawn on it and the bounding roads in the margin) into a GeoJSON file of area outlines and the 15-mile circle that the CBC Circle Manager imports.
metadata:
  version: "1.0.0"
---

# Circle and area maps from images

The result is one GeoJSON file. Its outlines follow real roads and rivers, cover the circle without overlaps, and each has the compiler's yes.

## Rules

- The compiler's images and everything made from them stay in `area-maps/<CIRCLE CODE>/` at the repo root. Git ignores that folder. Never commit them or copy them anywhere else in the repo.
- Never invent a boundary. An unreadable note, a road you can't find, or a drawing that disagrees with the margin goes to the compiler as a question.
- Outlines come from OpenStreetMap lines, never from pixels. The image tells you which roads bound the area and where its corners are.
- `<script>` below means `node .agents/skills/circle-maps-from-images/scripts/area-maps.ts`, run from the repo root after `npm ci`. Fetching roads needs network access. Without it, stop and say so.

## 1. Gather

Ask only for what is missing:

- The images: a folder or files, usually one PDF or photo per area. If you can't read a PDF, convert it with `pdftoppm -r 100 -png`.
- The circle center as `lat,lng`. In the manager, **Export Map as KML** with the circle layer on writes a `Circle center` placemark (KML coordinates are `lng,lat`). Otherwise the compiler reads it from their Audubon circle.

## 2. Read each image

Each image stays in context for the rest of the session once read. If you can start subagents, give each one image and have it return only the notes entry below. Otherwise read one image, write its entry, then read the next. Look at an image again only to settle a question.

Write one entry per area in `area-maps/<CODE>/notes.md`:

- Area code and name, and the margin notes word for word.
- The roads, rivers, and other lines the drawn boundary follows, in order around the area.
- Each corner as two names, such as `Portland Ave & Minnesota River`, from the printed street labels next to it.
- Sides on the circle edge.
- Conflicts. Example: the margin says `494 - North` but the line is drawn on E 78th St, just south of the freeway. Check the neighbors' notes: if the areas next door name 494, the drawing is likely loose.

Ask the compiler about every conflict and unclear corner, all areas in one list, before you build.

## 3. Fetch each road and river

Save each line once, in `area-maps/<CODE>/roads/<name>.json`. Every area that shares the line uses that same file, so neighbors share one edge. The `fetch` command runs an Overpass API query, retries while the server is busy, saves the answer, and prints one line: the way count and where they lie. Never read the saved file. Use the circle's box or a tighter one (`south,west,north,east`):

```sh
<script> fetch '[out:json][timeout:60];way["highway"]["name"~"^Portland Av"](44.79,-93.33,44.87,-93.18);out tags geom;' \
  --out area-maps/<CODE>/roads/portland.json
```

- OpenStreetMap spells names out: `Portland Avenue South`. Match the start with `~"^Portland Av"`.
- Numbered highways match on `ref`: `["ref"~"(^|;)I 494(;|$)"]`, `MN 77`, `US 169`, `I 35W`.
- Rivers: `way["waterway"="river"]["name"="Minnesota River"]`. Railroads: `way["railway"="rail"]` with a name or operator.
- Check that the printed span fits where the image puts the road. A span much larger means the same name elsewhere in the box: narrow the box.
- `gave no answer after 4 tries`: wait a few minutes and run it again, or stop and tell the compiler the server is busy.
- `refused the query`: fix the query from the error text it prints.

## 4. Build each area

Write a plan per area in `area-maps/<CODE>/plans/<code>.json`. Paths resolve from the plan's folder.

```json
{
  "name": "17 - Bloomington",
  "sides": [
    { "label": "I-494", "road": "../roads/i494.json", "direction": "east" },
    { "label": "Cedar Ave (MN 77)", "road": "../roads/cedar.json", "direction": "south" },
    { "label": "Minnesota River", "road": "../roads/river.json" },
    { "label": "Portland Ave", "road": ["../roads/portland.json", "../roads/portland-to-river.geojson"], "direction": "north" }
  ]
}
```

- `name` starts with the area code, such as `17 - Bloomington` or `Area 4N`. The manager takes the code from it.
- List the sides in order around the area, either way round. Each side runs from where it meets the side before it to where it meets the side after it.
- A side on the circle edge is `{ "label": "circle", "circle": true }`. It takes the shorter way around; add `"arc": "long"` for an area that holds more than half the circle's edge.
- `direction` keeps one carriageway of a divided road. Give a road the same direction in every plan.
- `near: [lng, lat]` picks the corner where a side crosses the next side more than once. A road on the circle edge always crosses the circle twice.
- A drawn piece fills in where the drawn line leaves the map's roads: past a road's end to the next side, or across a break in a road. Write it as a GeoJSON LineString from a road end the error names, and add it to that side's `road` list. Tell the compiler about each drawn piece.

Build: `<script> outline area-maps/<CODE>/plans/17.json --center <lat,lng> --out area-maps/<CODE>/areas/17.geojson`.

| Error | Fix |
| --- | --- |
| `branches at` | Add `direction`, or narrow the query to drop the branch |
| `has a break between its two corners` | Check the image. If the line runs across, add a drawn piece between the two ends it names |
| `<side> ends at <point>, N m short of <other side>` | Wrong road, or the drawn line goes on: add a drawn piece to `<side>` from `<point>` to just past `<other side>` |
| `meets ... N times` | Add `near` at the right corner. A road that jogs at an intersection gives two crossings close together: pick the one on the stretch that continues the side |

## 5. Check the circle

```sh
<script> check area-maps/<CODE>/areas/*.geojson --center <lat,lng> --out area-maps/<CODE>/<CODE>-areas.geojson
```

It writes the import file, every area plus the circle outline, and prints `gaps`, `overlaps`, and `outsideCircle` as JSON. Each gap and overlap gives its size and a sample point; `gapCount` and `overlapCount` give the totals when the lists show only the largest.

- Overlap: two plans use different lines for their shared edge. Give both the same road file and direction.
- Outside the circle: an edge area needs the circle as a side.
- Gap: a missing area, or land no area covers. Ask the compiler about each gap that no unbuilt area explains; some circles leave water or closed land out.

Repeat until there are no overlaps and the compiler has ruled on every gap.

## 6. The compiler confirms each area

The compiler imports `<CODE>-areas.geojson` with the map's **Import KML / KMZ / GeoJSON** button. A circle not yet in the manager can be created from the file instead; its circle outline gives the true center. Importing again replaces outlines with the same area codes.

For each area, give the compiler its name, its sides, any drawn pieces, and each conflict with how it was settled. Ask whether the outline matches their paper map. Record each yes in `notes.md`. On a no, fix the plan, build, check, and have them import again. The work is done when every area has a yes.
