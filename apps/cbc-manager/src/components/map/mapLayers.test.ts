import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Map as MapLibreMap } from 'maplibre-gl';
import {
  CIRCLE_FILL_LAYER,
  NEARBY_CIRCLES_SOURCE,
  addAreaLayers,
  addCircleLayers,
  addNearbyCircleLayers,
} from './mapLayers.ts';

function recordingMap() {
  const sources: Array<{ id: string; spec: { attribution?: string } }> = [];
  const layers: Array<{ id: string; source: string; beforeId?: string }> = [];
  const map = {
    getSource: (id: string) => sources.find((s) => s.id === id),
    addSource: (id: string, spec: { attribution?: string }) => sources.push({ id, spec }),
    addLayer: (layer: { id: string; source: string }, beforeId?: string) => layers.push({ ...layer, beforeId }),
  } as unknown as MapLibreMap;
  return { map, sources, layers };
}

test('every layer reads from a source added before it', () => {
  const { map, sources, layers } = recordingMap();
  addCircleLayers(map);
  addNearbyCircleLayers(map, CIRCLE_FILL_LAYER);
  addAreaLayers(map);
  const sourceIds = sources.map((s) => s.id);
  for (const layer of layers) {
    assert.ok(sourceIds.includes(layer.source), `${layer.id} reads ${layer.source}`);
  }
});

test('nearby circle layers sit underneath the active circle and carry the Audubon credit', () => {
  const { map, sources, layers } = recordingMap();
  addCircleLayers(map);
  addNearbyCircleLayers(map, CIRCLE_FILL_LAYER);
  addNearbyCircleLayers(map, CIRCLE_FILL_LAYER);

  const nearbySource = sources.find((s) => s.id === NEARBY_CIRCLES_SOURCE);
  assert.ok(nearbySource?.spec.attribution?.includes('National Audubon Society'));
  assert.ok(nearbySource?.spec.attribution?.includes('Birds Canada'));

  const nearbyLayers = layers.filter((l) => l.source === NEARBY_CIRCLES_SOURCE);
  assert.equal(nearbyLayers.length, 3);
  assert.ok(nearbyLayers.every((l) => l.beforeId === CIRCLE_FILL_LAYER));
});

test('area outline draws above the fill and its white halo', () => {
  const { map, layers } = recordingMap();
  addAreaLayers(map);
  assert.deepEqual(
    layers.map((l) => l.id),
    ['cbc-areas-fill', 'cbc-areas-outline-halo', 'cbc-areas-outline']
  );
});
