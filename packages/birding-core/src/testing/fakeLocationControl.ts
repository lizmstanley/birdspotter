import type { GeolocateControl } from 'maplibre-gl';

type WatchState = GeolocateControl['_watchState'];
type Handler = (payload?: unknown) => void;

type ClickListener = (event: { stopPropagation: () => void }) => void;

/** A control's container: its capture click listeners run before a child's own listener and can stop it. */
export class FakeElement {
  private readonly captureListeners: ClickListener[] = [];

  addEventListener(_type: 'click', listener: ClickListener, options?: { capture?: boolean }): void {
    if (options?.capture) this.captureListeners.push(listener);
  }

  /** Clicks a child; the child's own listener runs unless a capture listener stopped the event. */
  clickChild(childListener: () => void): void {
    let isStopped = false;
    const event = { stopPropagation: () => (isStopped = true) };
    for (const listener of this.captureListeners) listener(event);
    if (!isStopped) childListener();
  }
}

/** Moves between watch states and fires events in the order MapLibre's GeolocateControl does. */
export class FakeLocationControl {
  _watchState: WatchState | undefined = 'OFF';
  _lastKnownPosition: GeolocationPosition | undefined;
  readonly _container = new FakeElement();
  /** The location button's classes, which show the watch state. */
  readonly buttonClasses = new Set<string>();
  readonly _geolocateButton = {
    classList: {
      add: (...names: string[]) => names.forEach((name) => this.buttonClasses.add(name)),
      remove: (...names: string[]) => names.forEach((name) => this.buttonClasses.delete(name)),
    },
  };
  triggerCount = 0;
  /** Each position the camera was moved to, in order. */
  readonly cameraMoves: GeolocationPosition[] = [];
  private readonly handlers = new Map<string, Set<Handler>>();

  _updateCamera(position: GeolocationPosition): void {
    this.cameraMoves.push(position);
  }

  on(type: string, handler: Handler): void {
    const set = this.handlers.get(type) ?? new Set<Handler>();
    set.add(handler);
    this.handlers.set(type, set);
  }

  off(type: string, handler: Handler): void {
    this.handlers.get(type)?.delete(handler);
  }

  trigger(): boolean {
    this.triggerCount += 1;
    if (this._watchState === 'OFF') this.moveTo('WAITING_ACTIVE', 'trackuserlocationstart');
    else if (this._watchState === 'BACKGROUND') this.moveTo('ACTIVE_LOCK', 'trackuserlocationstart');
    else this.moveTo('OFF', 'trackuserlocationend');
    return true;
  }

  panAway(): void {
    this.moveTo('BACKGROUND', 'trackuserlocationend');
  }

  locate(lng: number, lat: number, timestamp = 0, accuracy = 10): void {
    if (this._watchState === 'WAITING_ACTIVE' || this._watchState === 'ACTIVE_ERROR') this._watchState = 'ACTIVE_LOCK';
    if (this._watchState === 'BACKGROUND_ERROR') this._watchState = 'BACKGROUND';
    const position = { coords: { longitude: lng, latitude: lat, accuracy }, timestamp };
    this._lastKnownPosition = position as GeolocationPosition;
    this.fire('geolocate', position);
  }

  fail(code: number): void {
    this._watchState = code === 1 ? 'OFF' : 'ACTIVE_ERROR';
    this.fire('error', { code });
  }

  private moveTo(state: WatchState, event: string): void {
    this._watchState = state;
    this.fire(event);
  }

  private fire(type: string, payload?: unknown): void {
    for (const handler of this.handlers.get(type) ?? []) handler(payload);
  }
}
