// Dashboard state: loaded from /api/state and kept current by /api/events (SSE).
// With ?mock in the URL, or in development without a server, it uses test data, so the look
// can be worked on alone. The built page on the Pi never does: there the server may still
// be starting, so it keeps trying. Fine-grained $state means a weather update repaints only
// the weather card.
import { mockState } from './mock';
import { mockPhotos } from './mockPhotos';
import type {
  CalendarSource,
  DashboardState,
  Display,
  Light,
  MusicLibrary,
  NowPlaying,
  Photos,
  Printer,
  Settings,
  SpotifyDevice,
  TrackPage,
  Update,
} from './types';

export const dash: DashboardState = $state({
  weather: null,
  calendars: null,
  events: null,
  music: null,
  lights: [],
  printer: null,
  photos: null,
  display: null,
  musicLibrary: null,
  settings: null,
});

export const DEFAULT_SETTINGS: Settings = {
  photoIntervalS: 20,
  photoOrder: 'random',
  saverAfterS: 300,
  nightEnabled: false,
  nightFrom: '22:00',
  nightTo: '06:30',
  hiddenPlaylists: [],
};

/** The settings in force: the server's, or the defaults until they arrive. */
export function settings(): Settings {
  return dash.settings ?? DEFAULT_SETTINGS;
}

/** Reads the calendars again now; resolves once they are read (the events arrive over SSE).
 *  False when a calendar could not be read or the server did not answer. */
export async function refreshCalendars(): Promise<boolean> {
  if (connection.mode === 'mock') {
    await new Promise((r) => setTimeout(r, 900));
    return true;
  }
  try {
    const res = await fetch('/api/calendars/refresh', { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

/** Changes settings: shown at once, kept by the server. */
export function saveSettings(change: Partial<Settings>): void {
  dash.settings = { ...settings(), ...change };
  void post('/api/settings', change);
}

export const connection = $state({ mode: 'connecting' as 'connecting' | 'live' | 'mock' | 'offline' });

// Generated landscapes stand in for Immich while the server has no photos (until stage D3).
let placeholderPhotos: Photos | null = null;

function setPhotos(photos: Photos | null): void {
  dash.photos = photos ?? placeholderPhotos;
}

function apply(update: Update): void {
  switch (update.topic) {
    case 'weather':
      dash.weather = update.data as DashboardState['weather'];
      break;
    case 'calendars':
      dash.calendars = update.data as CalendarSource[] | null;
      break;
    case 'events':
      dash.events = update.data as DashboardState['events'];
      break;
    case 'music':
      dash.music = update.data as NowPlaying | null;
      break;
    case 'lights':
      dash.lights = update.data as Light[];
      break;
    case 'printer':
      dash.printer = update.data as Printer | null;
      break;
    case 'photos':
      setPhotos(update.data as Photos | null);
      break;
    case 'display':
      dash.display = update.data as Display | null;
      break;
    case 'musicLibrary':
      dash.musicLibrary = update.data as MusicLibrary | null;
      break;
    case 'settings':
      dash.settings = update.data as Settings | null;
      break;
  }
}

function useMock(): void {
  Object.assign(dash, mockState());
  connection.mode = 'mock';
  void mockPhotos().then((photos) => {
    dash.photos = photos;
  });
}

const RETRY_MS = 2000;

export async function connect(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.has('mock') || params.has('demo')) {
    useMock();
    return;
  }
  for (;;) {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const state = (await res.json()) as DashboardState;
      Object.assign(dash, state);
      setPhotos(state.photos);
      break;
    } catch (e) {
      if (import.meta.env.DEV) {
        console.warn('No dashboard server, using test data:', e);
        useMock();
        return;
      }
      connection.mode = 'offline';
      await new Promise((r) => setTimeout(r, RETRY_MS));
    }
  }
  void mockPhotos(true).then((photos) => {
    placeholderPhotos = photos;
    if (!dash.photos) dash.photos = photos;
  });
  const events = new EventSource('/api/events');
  events.addEventListener('update', (ev) => apply(JSON.parse((ev as MessageEvent<string>).data) as Update));
  events.onopen = () => (connection.mode = 'live');
  events.onerror = () => (connection.mode = 'offline'); // EventSource reconnects by itself
}

async function post(path: string, body?: unknown): Promise<void> {
  if (connection.mode === 'mock') return;
  await fetch(path, {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

export function setLight(id: string, change: Partial<Pick<Light, 'on' | 'brightness' | 'color' | 'white'>>): void {
  const light = dash.lights.find((l) => l.id === id);
  if (light) Object.assign(light, change); // show it at once; the server confirms over SSE
  void post(`/api/lights/${encodeURIComponent(id)}`, change);
}

export function music(action: 'play' | 'pause' | 'next' | 'previous'): void {
  const m = dash.music;
  if (m && (action === 'play' || action === 'pause')) {
    m.progressMs += m.isPlaying ? Date.now() - m.readAt : 0;
    m.readAt = Date.now();
    m.isPlaying = action === 'play';
  }
  void post(`/api/music/${action}`);
}

/** Plays a playlist or album, from the track `offset` when given (the rest of the list
 *  follows); on `deviceId` when nothing is active yet. */
export function playContext(uri: string, deviceId?: string, offset?: string): void {
  void post('/api/music/context', { uri, ...(deviceId ? { deviceId } : {}), ...(offset ? { offset } : {}) });
}

/** A page of the tracks of a playlist, album or the liked songs; null when Spotify does not
 *  give them. */
export async function fetchTracks(uri: string, offset = 0, limit = 50): Promise<TrackPage | null> {
  if (connection.mode === 'mock') {
    const names = ['Intro', 'Wait', 'Reunion', 'Splendor', 'Claudia Lewis', 'This Bright Flash', 'Soon, My Friend',
      'Steve McQueen', 'Echoes of Mine', 'Ok Pal', 'Klaus I Love You', 'New Map', 'My Tears Are Becoming a Sea'];
    const all = names.map((name, i) => ({ name, artist: 'M83', uri: `${uri}:t${i}`, durationMs: 180_000 + i * 13_000 }));
    return { tracks: all.slice(offset, offset + limit), total: all.length };
  }
  try {
    const res = await fetch(`/api/music/tracks?uri=${encodeURIComponent(uri)}&offset=${offset}&limit=${limit}`);
    return res.ok ? ((await res.json()) as TrackPage) : null;
  } catch {
    return null;
  }
}

/** Moves the playback to another Spotify device. */
export function transferTo(deviceId: string): void {
  void post('/api/music/device', { id: deviceId });
}

/** Volume of the playing device, 0-100. */
export function setVolume(percent: number): void {
  if (dash.music) dash.music.volume = percent;
  void post('/api/music/volume', { percent });
}

/** The Spotify devices to choose from; fetched when the picker opens. */
export async function fetchDevices(): Promise<SpotifyDevice[]> {
  if (connection.mode === 'mock') {
    return [
      { id: 'mock-speaker', name: 'Głośnik w salonie', type: 'Speaker', isActive: true, volume: 45 },
      { id: 'mock-pc', name: 'Komputer', type: 'Computer', isActive: false, volume: 80 },
      { id: 'mock-phone', name: 'iPhone', type: 'Smartphone', isActive: false, volume: 100 },
    ];
  }
  try {
    const res = await fetch('/api/music/devices');
    return res.ok ? ((await res.json()) as SpotifyDevice[]) : [];
  } catch {
    return [];
  }
}

/** Backlight brightness of the screen, 0-100; the server writes it to /sys/class/backlight. */
export function setBrightness(brightness: number): void {
  dash.display = { brightness };
  void post('/api/display', { brightness });
}
