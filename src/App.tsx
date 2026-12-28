import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Check, Compass,
  Globe2, Heart, Image, MapPin, Moon, Plus, Search, Settings2, Share2, Sparkles,
  Sun, Telescope, Trash2, X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AtlasCanvas } from "./AtlasCanvas";
import { countries, sampleAdventures, type Adventure, type TripStatus } from "./data";
import type { User } from "firebase/auth";

const cloudEnabled = Boolean(import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_AUTH_DOMAIN && import.meta.env.VITE_FIREBASE_PROJECT_ID && import.meta.env.VITE_FIREBASE_APP_ID);

type View = "Explore" | "Bucket list" | "Journal" | "Photos" | "Milestones";
type CountryStatus = "None" | "Bucket list" | "Visited";
const views: { name: View; icon: typeof Compass }[] = [
  { name: "Explore", icon: Compass },
  { name: "Bucket list", icon: Bookmark },
  { name: "Journal", icon: Image },
  { name: "Photos", icon: Heart },
  { name: "Milestones", icon: Sparkles },
];
const storageKey = "terrapulse.atlas.v1";
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

type SavedState = {
  adventures: Adventure[];
  countryOverrides: Record<string, { status: CountryStatus; years: number[] }>;
  categories: string[];
  theme: "light" | "dark";
  samplesSeeded: boolean;
};

const initialState = (): SavedState => {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return { ...JSON.parse(saved) as SavedState, samplesSeeded: true };
  } catch {
    // Keep the atlas available if browser storage is disabled or malformed.
  }
  return {
    adventures: sampleAdventures,
    countryOverrides: { IN: { status: "Bucket list", years: [] } },
    categories: ["Mountain", "Coast", "High altitude", "Slow travel"],
    theme: "light",
    samplesSeeded: true,
  };
};

export default function App() {
  const [saved, setSaved] = useState<SavedState>(initialState);
  const [view, setView] = useState<View>("Explore");
  const [projection, setProjection] = useState<"globe" | "flat">("globe");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"All" | "Visited" | "Planned">("All");
  const [dialog, setDialog] = useState<"add" | "settings" | "category" | "share" | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<Adventure | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<(typeof countries)[number] | null>(null);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<"local" | "connecting" | "synced" | "offline">("local");
  const [issTelemetry, setIssTelemetry] = useState<{ latitude: number; longitude: number; altitudeKm: number; velocityKmh: number } | null>(null);
  const savedRef = useRef(saved);
  const cloudSnapshotRef = useRef("");
  const cloudIdsRef = useRef<string[]>([]);

  savedRef.current = saved;

  useEffect(() => {
    if (!cloudEnabled) return;
    let active = true;
    let stop: () => void = () => {};
    void import("./firebase").then(({ observeAuth }) => {
      if (active) stop = observeAuth(setUser);
    });
    return () => { active = false; stop(); };
  }, []);

  useEffect(() => {
    if (!user) {
      setCloudReady(false);
      setCloudStatus("local");
      return;
    }
    let active = true;
    let stopWatching: () => void = () => {};
    setCloudReady(false);
    setCloudStatus("connecting");
    void import("./firebase").then(({ loadCloudAtlas, watchCloudAtlas }) => loadCloudAtlas(user.uid).then((remote) => {
      if (!active) return;
      const next: SavedState = {
        adventures: remote.adventures,
        countryOverrides: (remote.preferences.countryOverrides as SavedState["countryOverrides"]) ?? {},
        categories: (remote.preferences.customCategories as string[]) ?? [],
        theme: savedRef.current.theme,
        samplesSeeded: remote.preferences.samplesSeeded === true,
      };
      savedRef.current = next;
      cloudIdsRef.current = remote.adventures.map((trip) => trip.id);
      cloudSnapshotRef.current = JSON.stringify(next);
      setSaved(next);
      stopWatching = watchCloudAtlas(
        user.uid,
        (adventures) => {
          if (!active) return;
          cloudIdsRef.current = adventures.map((trip) => trip.id);
          const current = savedRef.current;
          const updated = { ...current, adventures };
          savedRef.current = updated;
          cloudSnapshotRef.current = JSON.stringify(updated);
          setSaved(updated);
          setCloudStatus("synced");
        },
        (preferences) => {
          if (!active) return;
          const current = savedRef.current;
          const updated: SavedState = {
            ...current,
            countryOverrides: (preferences.countryOverrides as SavedState["countryOverrides"]) ?? {},
            categories: (preferences.customCategories as string[]) ?? [],
            samplesSeeded: preferences.samplesSeeded === true,
          };
          savedRef.current = updated;
          cloudSnapshotRef.current = JSON.stringify(updated);
          setSaved(updated);
          setCloudStatus("synced");
        },
        (error) => { setCloudStatus("offline"); setToast(`Cloud sync paused: ${error.message}`); },
      );
      setCloudReady(true);
      setCloudStatus("synced");
    })).catch((error: unknown) => {
      if (!active) return;
      setCloudStatus("offline");
      setToast(error instanceof Error ? error.message : "Could not load your cloud atlas.");
    });
    return () => { active = false; stopWatching(); };
  }, [user]);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch { setToast("Browser storage is full; some changes may not persist."); }
    document.documentElement.classList.toggle("dark", saved.theme === "dark");
    if (user && cloudReady) {
      const serialized = JSON.stringify(saved);
      if (serialized === cloudSnapshotRef.current) return;
      cloudSnapshotRef.current = serialized;
      setCloudStatus("connecting");
      void import("./firebase").then(({ saveCloudAtlas }) => saveCloudAtlas(user.uid, saved.adventures, {
        countryOverrides: saved.countryOverrides,
        customCategories: saved.categories,
        samplesSeeded: saved.samplesSeeded,
      }, cloudIdsRef.current)).then(() => {
        cloudIdsRef.current = saved.adventures.map((trip) => trip.id);
        setCloudStatus("synced");
      }).catch((error: unknown) => {
        setCloudStatus("offline");
        setToast(error instanceof Error ? `Saved on device; cloud sync paused: ${error.message}` : "Saved on device; cloud sync paused.");
      });
    }
  }, [cloudReady, saved, user]);

  useEffect(() => {
    const handler = (event: Event) => {
      const prompt = event as BeforeInstallPromptEvent;
      prompt.preventDefault();
      setInstallPrompt(prompt);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  useEffect(() => {
    let active = true;
    let timer = 0;
    const refresh = async () => {
      try {
        const response = await fetch("/api/telemetry/live");
        if (!response.ok) throw new Error("Telemetry is unavailable.");
        const result = await response.json() as { iss: { latitude: number; longitude: number; altitudeKm: number; velocityKmh: number } };
        if (active) setIssTelemetry(result.iss);
      } catch {
        if (active) setIssTelemetry(null);
      }
      if (active) timer = window.setTimeout(() => { void refresh(); }, 25_000);
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const visited = useMemo(() => new Set([
    ...saved.adventures.filter((trip) => trip.status === "visited").map((trip) => trip.countryCode),
    ...Object.entries(saved.countryOverrides).filter(([, state]) => state.status === "Visited").map(([code]) => code),
  ]), [saved]);
  const filteredTrips = useMemo(() => saved.adventures.filter((trip) => {
    const matchesText = `${trip.title} ${trip.region} ${trip.country} ${trip.category}`.toLowerCase().includes(query.toLowerCase());
    const matchesStatus = filter === "All" || trip.status === filter.toLowerCase();
    return matchesText && matchesStatus;
  }), [filter, query, saved.adventures]);
  const visitedCountries = visited.size;
  const totalSpent = saved.adventures.filter((trip) => trip.status === "visited").reduce((sum, trip) => sum + trip.cost, 0);

  const update = (mutator: (state: SavedState) => SavedState) => setSaved((current) => mutator(current));
  const notify = (message: string) => setToast(message);

  const addAdventure = (trip: Adventure) => {
    update((state) => ({ ...state, adventures: [trip, ...state.adventures], categories: state.categories.includes(trip.category) ? state.categories : [...state.categories, trip.category] }));
    setDialog(null);
    notify("Adventure added to your atlas.");
  };

  const toggleVisited = (trip: Adventure) => {
    update((state) => ({
      ...state,
      adventures: state.adventures.map((item) => item.id === trip.id ? { ...item, status: item.status === "visited" ? "planned" : "visited" } : item),
    }));
    setSelectedTrip(null);
    notify(trip.status === "visited" ? "Moved back to your bucket list." : "Marked as visited. What a story.");
  };

  const changeCountryStatus = (code: string, status: CountryStatus) => {
    update((state) => ({ ...state, countryOverrides: { ...state.countryOverrides, [code]: { status, years: state.countryOverrides[code]?.years ?? [] } } }));
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), ...saved }, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `terrapulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    notify("Your atlas backup is ready.");
  };

  const restoreBackup = async (file?: File) => {
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text()) as Partial<SavedState>;
      if (!Array.isArray(incoming.adventures) || incoming.adventures.some((trip) => !trip.id || !trip.title)) throw new Error("This file is not a TerraPulse backup.");
      update((current) => ({
        ...current,
        ...incoming,
        adventures: [...(incoming.adventures ?? []), ...current.adventures.filter((trip) => !incoming.adventures?.some((candidate) => candidate.id === trip.id))],
      }));
      setDialog(null);
      notify("Backup restored and merged with this device.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not read that backup.");
    }
  };

  const deleteAll = () => {
    if (!window.confirm("Delete all adventures and country progress stored on this device? This cannot be undone.")) return;
    if (user) void import("./firebase").then(({ clearCloudUserData }) => clearCloudUserData(user.uid))
      .then(() => { cloudIdsRef.current = []; })
      .catch((error: unknown) => notify(error instanceof Error ? `Device data cleared; cloud deletion failed: ${error.message}` : "Device data cleared; cloud deletion failed."));
    localStorage.removeItem(storageKey);
    setSaved({ adventures: [], countryOverrides: {}, categories: [], theme: saved.theme, samplesSeeded: true });
    setDialog(null);
    notify("This device's atlas data has been deleted.");
  };

  const loadSamples = () => {
    update((state) => ({ ...state, adventures: [...sampleAdventures, ...state.adventures.filter((trip) => !trip.id.startsWith("sample-"))] }));
    setDialog(null);
    notify("Curated Indian expeditions added.");
  };

  if (location.pathname === "/privacy" || location.pathname === "/delete-account") {
    return <LegalPage deletion={location.pathname === "/delete-account"} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setView("Explore")} aria-label="TerraPulse Atlas home">
          <span className="brand-mark"><Compass size={19} strokeWidth={1.7} /></span>
          <span className="brand-name">terra<span>pulse</span><small>ATLAS</small></span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          {views.map(({ name, icon: Icon }) => (
            <button key={name} className={`nav-item ${view === name ? "active" : ""}`} onClick={() => setView(name)}>
              <Icon size={16} strokeWidth={1.8} /><span>{name}</span>
              {name === "Bucket list" && <span className="nav-count">{saved.adventures.filter((trip) => trip.status === "planned").length}</span>}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <span className="sync-state"><span className={`sync-dot ${cloudStatus === "offline" ? "offline-dot" : ""}`} />{user ? cloudStatus === "synced" ? "Cloud synced" : cloudStatus === "connecting" ? "Syncing…" : "Offline · saved here" : "Saved on this device"}</span>
          {cloudEnabled && <button className="account-button" onClick={async () => {
            try {
              if (user) await (await import("./firebase")).signOutGoogle();
              else await (await import("./firebase")).signInWithGoogle();
            } catch (error) {
              notify(error instanceof Error ? error.message : "Google sign-in failed.");
            }
          }}>{user ? "Sign out" : "Continue with Google"}</button>}
          <button className="icon-btn theme-toggle" title="Toggle color theme" onClick={() => update((state) => ({ ...state, theme: state.theme === "dark" ? "light" : "dark" }))}>
            {saved.theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="avatar" title="Open settings" onClick={() => setDialog("settings")}>A</button>
        </div>
      </header>

      <main className="page-wrap">
        <section className="welcome-row">
          <div>
            <p className="eyebrow"><span className="eyebrow-line" /> YOUR WORLD, IN THE MAKING</p>
            <h1>{view === "Explore" ? <>Keep your <em>world</em> close.</> : view === "Bucket list" ? <>Places worth <em>dreaming</em> of.</> : view === "Journal" ? <>Every mile has a <em>memory.</em></> : view === "Photos" ? <>Little windows to <em>elsewhere.</em></> : <>Look how far you’ve <em>wandered.</em></>}</h1>
            <p className="welcome-copy">A living atlas for everywhere you’ve been, and everywhere you still want to go.</p>
          </div>
          <div className="welcome-actions">
            {installPrompt && <button className="button button-quiet" onClick={async () => { await installPrompt.prompt(); setInstallPrompt(null); }}>Install app <ArrowDownToLine size={15} /></button>}
            <button className="button button-primary" onClick={() => setDialog("add")}><Plus size={17} /> Add adventure</button>
          </div>
        </section>

        <section className="stats-row" aria-label="Your travel statistics">
          <Stat label="COUNTRIES VISITED" value={`${visitedCountries.toString().padStart(2, "0")}`} hint={`${Math.round((visitedCountries / 195) * 100)}% of the world`} icon={<Globe2 size={17} />} />
          <Stat label="ON YOUR LIST" value={`${saved.adventures.filter((trip) => trip.status === "planned").length.toString().padStart(2, "0")}`} hint="adventures ahead" icon={<Bookmark size={17} />} />
          <Stat label="TRIPS RECORDED" value={`${saved.adventures.filter((trip) => trip.status === "visited").length.toString().padStart(2, "0")}`} hint="and counting" icon={<MapPin size={17} />} />
          <Stat label="TRAVEL FUND" value={currency.format(totalSpent)} hint="spent on the good stuff" icon={<Sparkles size={17} />} />
        </section>

        {view === "Explore" && (
          <section className="explore-layout">
            <div className="atlas-panel">
              <div className="atlas-header">
                <div><p className="section-kicker">YOUR PERSONAL ORBIT</p><h2>The world, at a glance</h2></div>
                <div className="projection-toggle" aria-label="Map projection">
                  <button className={projection === "globe" ? "selected" : ""} onClick={() => setProjection("globe")}><Globe2 size={14} /> Globe</button>
                  <button className={projection === "flat" ? "selected" : ""} onClick={() => setProjection("flat")}><MapPin size={14} /> Flat map</button>
                </div>
              </div>
              <div className={`atlas-stage ${projection}`}>
                <AtlasCanvas adventures={saved.adventures} projection={projection} onSelectTrip={setSelectedTrip} onSelectCountry={(code) => setSelectedCountry(countries.find((item) => item.code === code) ?? null)} />
                <div className="orbit-tag"><span className="orbit-live-dot" /> LIVE ORBITAL VIEW <span className="tag-divider">/</span> EARTH</div>
                <button className="map-focus focus-iss" onClick={() => notify(issTelemetry ? `ISS · ${issTelemetry.altitudeKm.toFixed(0)} km · ${issTelemetry.latitude.toFixed(2)}°, ${issTelemetry.longitude.toFixed(2)}°` : "Live ISS telemetry is temporarily unavailable.")} title="Inspect International Space Station telemetry"><Telescope size={14} /><span>ISS</span></button>
                <button className="map-focus focus-moon" onClick={() => notify("Moon ephemeris preview · waxing crescent · approx. 384,400 km")} title="Inspect Moon phase"><Moon size={14} /><span>MOON</span></button>
                <div className="map-hint"><span className="drag-icon">✳</span> Drag to rotate</div>
                <div className="map-legend"><span><i className="legend-dot visited-dot" /> Visited</span><span><i className="legend-dot planned-dot" /> On your list</span></div>
              </div>
              <div className="atlas-footer"><span><span className="footer-pulse" /> YOUR ATLAS IS UP TO DATE</span><span>DRAG TO EXPLORE <span className="coordinates">34°09′N · 77°34′E</span></span></div>
            </div>
            <aside className="side-column">
              <div className="panel-title-row"><div><p className="section-kicker">THE NEXT CHAPTER</p><h2>On the horizon</h2></div><button className="text-link" onClick={() => setView("Bucket list")}>See all <ArrowRight size={14} /></button></div>
              {saved.adventures.filter((trip) => trip.status === "planned").slice(0, 3).map((trip, index) => (
                <button key={trip.id} className="horizon-card" onClick={() => setSelectedTrip(trip)}>
                  <span className="horizon-image" style={{ backgroundImage: `url("${trip.image}")` }}><span className="image-index">0{index + 1}</span></span>
                  <span className="horizon-details"><span className="horizon-country">{trip.country} <span>·</span> {trip.region}</span><strong>{trip.title}</strong><span className="horizon-category">{trip.category}</span></span>
                  <ArrowUpRight size={15} className="horizon-arrow" />
                </button>
              ))}
              <div className="quote-card">
                <span className="quote-mark">“</span>
                <p>We travel not to escape life, but for life not to escape us.</p>
                <span className="quote-credit">— ROBIN YOUNG</span>
                <span className="quote-stamp">FIELD<br />NOTES<br /><b>№ 01</b></span>
              </div>
              <button className="country-quick-link" onClick={() => setSelectedCountry(countries[0])}><span className="quick-flag">🇮🇳</span><span><strong>India</strong><small>Explore your country tracker</small></span><ArrowRight size={15} /></button>
            </aside>
          </section>
        )}

        {view === "Bucket list" && (
          <section className="workspace-grid">
            <div className="list-panel">
              <div className="panel-title-row"><div><p className="section-kicker">YOUR NEXT CHAPTER</p><h2>Expeditions & ideas</h2></div><button className="button button-outline small" onClick={() => setDialog("add")}><Plus size={15} /> New</button></div>
              <div className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a place or feeling…" aria-label="Search adventures" /><kbd>⌘ K</kbd></div>
              <div className="filter-row">{(["All", "Visited", "Planned"] as const).map((item) => <button key={item} className={`filter-chip ${filter === item ? "active" : ""}`} onClick={() => setFilter(item)}>{item}<span>{item === "All" ? saved.adventures.length : saved.adventures.filter((trip) => trip.status === item.toLowerCase()).length}</span></button>)}</div>
              <div className="adventure-list">
                {filteredTrips.map((trip) => <AdventureRow key={trip.id} trip={trip} onClick={() => setSelectedTrip(trip)} />)}
                {filteredTrips.length === 0 && <div className="empty-state"><Compass size={26} /><h3>No matching adventures</h3><p>Try another search, or add a new destination.</p><button className="text-link" onClick={() => setDialog("add")}>Add adventure <ArrowRight size={15} /></button></div>}
              </div>
              <button className="add-list-link" onClick={() => setDialog("add")}><Plus size={16} /> Add a place to your list</button>
            </div>
            <div className="mini-map-panel">
              <div className="panel-title-row"><div><p className="section-kicker">WHERE TO NEXT?</p><h2>Map your daydreams</h2></div><button className="icon-btn tiny" onClick={() => setProjection(projection === "globe" ? "flat" : "globe")} title="Switch map projection"><Globe2 size={16} /></button></div>
              <div className={`mini-map ${projection}`}><AtlasCanvas adventures={saved.adventures} projection={projection} onSelectTrip={setSelectedTrip} onSelectCountry={(code) => setSelectedCountry(countries.find((item) => item.code === code) ?? null)} /><span className="mini-map-scale">0°  ·  90°E  ·  180°</span></div>
              <div className="map-summary"><span><i className="legend-dot planned-dot" /> {saved.adventures.filter((trip) => trip.status === "planned").length} waiting to happen</span><button className="text-link" onClick={() => setView("Explore")}>Open atlas <ArrowUpRight size={14} /></button></div>
            </div>
          </section>
        )}

        {view === "Journal" && <JournalView trips={saved.adventures.filter((trip) => trip.status === "visited")} onOpen={setSelectedTrip} />}
        {view === "Photos" && <PhotosView trips={saved.adventures} onOpen={setSelectedTrip} />}
        {view === "Milestones" && <MilestonesView trips={saved.adventures} visited={visitedCountries} categories={saved.categories} onCountries={() => setSelectedCountry(countries[0])} onShare={() => setDialog("share")} onCategories={() => setDialog("category")} />}

        <footer className="site-footer"><span>© 2025 TERRAPULSE ATLAS</span><span>MADE FOR THE MILES BETWEEN <Heart size={12} fill="currentColor" /></span><div><a href="/privacy">Privacy</a><a href="/delete-account">Delete account</a><button onClick={() => setDialog("settings")}>Settings</button></div></footer>
      </main>
      <nav className="mobile-bottom-nav" aria-label="Main navigation">
        {views.map(({ name, icon: Icon }) => <button key={name} className={view === name ? "active" : ""} onClick={() => setView(name)}><Icon size={17} /><span>{name}</span></button>)}
      </nav>

      <AnimatePresence>
        {dialog === "add" && <AddAdventureModal onClose={() => setDialog(null)} onSave={addAdventure} categories={saved.categories} />}
        {dialog === "settings" && <SettingsModal theme={saved.theme} onTheme={() => update((state) => ({ ...state, theme: state.theme === "dark" ? "light" : "dark" }))} onClose={() => setDialog(null)} onExport={exportBackup} onRestore={() => fileRef.current?.click()} onLoadSamples={loadSamples} onDelete={deleteAll} />}
        {dialog === "category" && <CategoryModal categories={saved.categories} onClose={() => setDialog(null)} onChange={(categories) => update((state) => ({ ...state, categories }))} />}
        {dialog === "share" && <ShareModal trips={saved.adventures} visited={visitedCountries} onClose={() => setDialog(null)} />}
        {selectedTrip && <TripModal trip={saved.adventures.find((trip) => trip.id === selectedTrip.id) ?? selectedTrip} onClose={() => setSelectedTrip(null)} onToggleVisited={toggleVisited} onDelete={() => { update((state) => ({ ...state, adventures: state.adventures.filter((trip) => trip.id !== selectedTrip.id) })); setSelectedTrip(null); notify("Adventure removed."); }} />}
        {selectedCountry && <CountryDrawer country={selectedCountry} trips={saved.adventures.filter((trip) => trip.countryCode === selectedCountry.code)} status={saved.countryOverrides[selectedCountry.code]?.status ?? (visited.has(selectedCountry.code) ? "Visited" : "None")} onStatus={(status) => changeCountryStatus(selectedCountry.code, status)} onClose={() => setSelectedCountry(null)} onAdd={() => { setSelectedCountry(null); setDialog("add"); }} />}
      </AnimatePresence>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(event) => { void restoreBackup(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      <AnimatePresence>{toast && <motion.div className="toast" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><Check size={16} />{toast}</motion.div>}</AnimatePresence>
    </div>
  );
}

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void> };

function Stat({ label, value, hint, icon }: { label: string; value: string; hint: string; icon: React.ReactNode }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><i>{icon}</i></div><div className="stat-number">{value}</div><div className="stat-hint">{hint}</div></div>;
}

function AdventureRow({ trip, onClick }: { trip: Adventure; onClick: () => void }) {
  return <button className="adventure-row" onClick={onClick}><span className="row-thumb" style={{ backgroundImage: `url("${trip.image}")` }} /><span className="row-info"><span className="row-country">{trip.country} <b>·</b> {trip.region}</span><strong>{trip.title}</strong><span className="row-meta"><span className={`status-mark ${trip.status}`} />{trip.status === "visited" ? "Visited" : "On your list"} <b>·</b> {trip.category}</span></span><ArrowUpRight size={16} className="row-arrow" /></button>;
}

function JournalView({ trips, onOpen }: { trips: Adventure[]; onOpen: (trip: Adventure) => void }) {
  return <section className="journal-layout"><div className="journal-heading"><div><p className="section-kicker">THE PLACES THAT STAY</p><h2>Notes from the road</h2></div><span className="journal-count">{trips.length} ENTRIES</span></div>{trips.length === 0 ? <EmptyPrompt title="Your journal is waiting" copy="Mark an adventure as visited to start your travel journal." /> : <div className="journal-feed">{trips.map((trip, index) => <motion.button initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }} key={trip.id} className="journal-card" onClick={() => onOpen(trip)}><span className="journal-cover" style={{ backgroundImage: `url("${trip.image}")` }}><span className="journal-stamp">FIELD<br />NOTES</span><span className="journal-photo-count"><Image size={13} /> 01</span></span><span className="journal-content"><span className="journal-date">{new Date(`${trip.date}T12:00:00`).toLocaleDateString("en", { day: "2-digit", month: "long", year: "numeric" }).toUpperCase()} <i>·</i> {trip.region.toUpperCase()}</span><strong>{trip.title}</strong><span className="journal-note">“{trip.note}”</span><span className="journal-bottom"><span><MapPin size={13} /> {trip.coordinates[0].toFixed(2)}°N, {trip.coordinates[1].toFixed(2)}°E</span><span>{currency.format(trip.cost)} <ArrowUpRight size={13} /></span></span></span></motion.button>)}</div>}</section>;
}

function PhotosView({ trips, onOpen }: { trips: Adventure[]; onOpen: (trip: Adventure) => void }) {
  return <section className="photos-layout"><div className="panel-title-row"><div><p className="section-kicker">POSTCARDS FROM YOUR PAST</p><h2>Collected moments</h2></div><span className="journal-count">{trips.length} PHOTOS</span></div><div className="photo-grid">{trips.map((trip, index) => <button key={trip.id} className={`photo-tile tile-${index % 4}`} style={{ backgroundImage: `linear-gradient(180deg, transparent 40%, rgba(12,21,28,.76)), url("${trip.image}")` }} onClick={() => onOpen(trip)}><span>{trip.region}<small>{trip.country} · {trip.date.slice(0, 4)}</small></span><ArrowUpRight size={16} /></button>)}</div>{trips.length === 0 && <EmptyPrompt title="No moments collected yet" copy="Your expedition photos will find a home here." />}</section>;
}

function MilestonesView({ trips, visited, categories, onCountries, onShare, onCategories }: { trips: Adventure[]; visited: number; categories: string[]; onCountries: () => void; onShare: () => void; onCategories: () => void }) {
  const byCategory = categories.map((category) => ({ category, count: trips.filter((trip) => trip.category === category).length })).filter((item) => item.count > 0);
  return <section className="milestones-layout"><div className="milestones-heading"><p className="section-kicker">A LITTLE PERSPECTIVE</p><h2>Everywhere, one step at a time.</h2><p>Your map is already telling a story. Here’s the view from up here.</p></div><div className="milestone-grid"><article className="milestone-card progress-card"><div className="card-overline">YOUR WORLD COVERAGE <Globe2 size={16} /></div><div className="progress-ring" style={{ "--progress": `${Math.max(3, visited / 195 * 100)}%` } as React.CSSProperties}><span><strong>{visited.toString().padStart(2, "0")}</strong><small>COUNTRIES</small></span></div><p>There are still <b>{Math.max(0, 195 - visited)}</b> countries out there. No rush.</p><button className="text-link" onClick={onCountries}>Open country tracker <ArrowRight size={14} /></button></article><article className="milestone-card timeline-card"><div className="card-overline">YOUR PASSPORT STAMPS <span>{trips.filter((trip) => trip.status === "visited").length} RECORDED</span></div><div className="timeline-list">{trips.filter((trip) => trip.status === "visited").length === 0 ? <p className="muted-copy">Your first stamp is just one adventure away.</p> : trips.filter((trip) => trip.status === "visited").slice(0, 4).map((trip) => <div key={trip.id} className="timeline-item"><span className="timeline-dot" /><span><b>{trip.region}</b><small>{trip.country} · {trip.date.slice(0, 4)}</small></span><span className="passport-stamp">{trip.countryCode}</span></div>)}</div></article><article className="milestone-card category-card"><div className="card-overline">TRAVEL, YOUR WAY <button onClick={onCategories}>MANAGE <Settings2 size={13} /></button></div>{byCategory.length ? byCategory.map((item, index) => <div className="category-meter" key={item.category}><span>{item.category}</span><span className={`meter meter-${index % 4}`}><i style={{ width: `${Math.min(100, 25 + item.count * 18)}%` }} /></span><b>{item.count}</b></div>) : <p className="muted-copy">Categories will appear as you plan your next trip.</p>}<button className="text-link manage-link" onClick={onCategories}>Manage categories <ArrowRight size={14} /></button></article><article className="milestone-card share-card"><span className="share-card-icon"><Share2 size={17} /></span><p className="section-kicker">A STORY WORTH SHARING</p><h3>Your world,<br />beautifully told.</h3><p>Make a little keepsake of your miles so far.</p><button className="button button-primary small" onClick={onShare}>Create a share card <ArrowRight size={14} /></button></article></div></section>;
}

function AddAdventureModal({ onClose, onSave, categories }: { onClose: () => void; onSave: (trip: Adventure) => void; categories: string[] }) {
  const [title, setTitle] = useState("");
  const [region, setRegion] = useState("");
  const [country, setCountry] = useState("India");
  const [status, setStatus] = useState<TripStatus>("planned");
  const [category, setCategory] = useState(categories[0] ?? "Slow travel");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [lat, setLat] = useState("20.5937");
  const [lng, setLng] = useState("78.9629");
  const [suggestions, setSuggestions] = useState<{ place_id: string; description: string }[]>([]);
  const [placeError, setPlaceError] = useState("");
  const [placeLoading, setPlaceLoading] = useState(false);

  useEffect(() => {
    const value = region.trim();
    if (value.length < 2) {
      setSuggestions([]);
      setPlaceError("");
      return;
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setPlaceLoading(true);
      try {
        const response = await fetch("/api/maps/autocomplete", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ query: value, region: countries.find((item) => item.name.toLowerCase() === country.toLowerCase())?.code ?? "IN" }),
        });
        const result = await response.json() as { error?: string } | { place_id: string; description: string }[];
        if (!response.ok) throw new Error("error" in result ? result.error : "Place search is unavailable.");
        setSuggestions(Array.isArray(result) ? result : []);
        setPlaceError("");
      } catch (error) {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setPlaceError(error instanceof Error ? error.message : "Place search is unavailable.");
        }
      } finally {
        if (!controller.signal.aborted) setPlaceLoading(false);
      }
    }, 350);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [country, region]);

  const choosePlace = async (placeId: string) => {
    try {
      const response = await fetch("/api/maps/place-details", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeId }),
      });
      const result = await response.json() as { error?: string } | { name: string; formatted_address: string; geometry: { location: { lat: number; lng: number } } };
      if (!response.ok) throw new Error("error" in result ? result.error : "Place details could not be loaded.");
      if ("geometry" in result) {
        setRegion(result.name);
        if (!title.trim()) setTitle(result.name);
        setLat(String(result.geometry.location.lat));
        setLng(String(result.geometry.location.lng));
        setSuggestions([]);
        setPlaceError("");
      }
    } catch (error) {
      setPlaceError(error instanceof Error ? error.message : "Place details could not be loaded.");
    }
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const matchingCountry = countries.find((item) => item.name.toLowerCase() === country.toLowerCase());
    onSave({
      id: crypto.randomUUID(), title: title.trim(), country: country.trim() || "Somewhere new",
      countryCode: matchingCountry?.code ?? "XX", continent: matchingCountry?.continent ?? "Unknown",
      region: region.trim() || title.trim(), coordinates: [Number(lat) || 0, Number(lng) || 0],
      date, status, category: category.trim() || "Unsorted",
      image: "/images/expedition.svg",
      note: note.trim() || "A new page waiting to be written.", cost: 0,
    });
  };
  return <Modal onClose={onClose} className="form-modal"><div className="modal-heading"><p className="section-kicker">A NEW PAGE IN YOUR ATLAS</p><h2>Where to next?</h2><p>Save a daydream, or a memory you want to keep.</p></div><form onSubmit={save} className="trip-form"><label>Adventure name<input required autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A week in the mountains" /></label><div className="form-row"><label className="place-search">Place or region<input autoComplete="off" value={region} onChange={(event) => setRegion(event.target.value)} placeholder={placeLoading ? "Searching places…" : "Search a place or region"} />{suggestions.length > 0 && <span className="place-suggestions">{suggestions.map((item) => <button type="button" key={item.place_id} onClick={() => void choosePlace(item.place_id)}>{item.description}</button>)}</span>}{placeError && <span className="places-error">{placeError}</span>}</label><label>Country<input value={country} onChange={(event) => setCountry(event.target.value)} placeholder="Country" /></label></div><div className="form-row"><label>Trip date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{[...categories, ...(categories.includes("Other") ? [] : ["Other"])].map((item) => <option key={item}>{item}</option>)}</select></label></div><label>Coordinates <span className="field-note">optional, for your map pin</span><div className="form-row coordinate-row"><input aria-label="Latitude" type="number" step="any" min="-90" max="90" value={lat} onChange={(event) => setLat(event.target.value)} /><input aria-label="Longitude" type="number" step="any" min="-180" max="180" value={lng} onChange={(event) => setLng(event.target.value)} /></div></label><div className="status-select"><button type="button" className={status === "planned" ? "selected" : ""} onClick={() => setStatus("planned")}><Bookmark size={15} /> On my list</button><button type="button" className={status === "visited" ? "selected" : ""} onClick={() => setStatus("visited")}><Check size={15} /> Been there</button></div><label>A note for later<textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="What are you looking forward to?" /></label><div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Save adventure</button></div></form></Modal>;
}

function TripModal({ trip, onClose, onToggleVisited, onDelete }: { trip: Adventure; onClose: () => void; onToggleVisited: (trip: Adventure) => void; onDelete: () => void }) {
  return <Modal onClose={onClose} className="trip-detail-modal"><div className="trip-detail-cover" style={{ backgroundImage: `linear-gradient(180deg, transparent 30%, rgba(10,17,21,.78)), url("${trip.image}")` }}><button className="modal-close light-close" onClick={onClose} aria-label="Close"><X size={18} /></button><span className="detail-location">{trip.country} <i>·</i> {trip.region}</span><h2>{trip.title}</h2></div><div className="trip-detail-body"><div className="detail-meta"><span><MapPin size={14} /> {trip.coordinates[0].toFixed(2)}°, {trip.coordinates[1].toFixed(2)}°</span><span>{new Date(`${trip.date}T12:00:00`).toLocaleDateString("en", { month: "long", year: "numeric" })}</span><span className="tag">{trip.category}</span></div><p className="detail-note">{trip.note}</p><div className="detail-cost"><span>TRIP DOSSIER · TOTAL SPEND</span><b>{currency.format(trip.cost)}</b></div><div className="modal-actions"><button className="button button-quiet danger-quiet" onClick={onDelete}><Trash2 size={15} /> Remove</button><button className="button button-primary" onClick={() => onToggleVisited(trip)}>{trip.status === "visited" ? <><Bookmark size={15} /> Move to bucket list</> : <><Check size={15} /> Mark as visited</>}</button></div><p className="offline-note"><span className="sync-dot" /> Saved to this device. Works offline.</p></div></Modal>;
}

function CountryDrawer({ country, trips, status, onStatus, onClose, onAdd }: { country: (typeof countries)[number]; trips: Adventure[]; status: CountryStatus; onStatus: (status: CountryStatus) => void; onClose: () => void; onAdd: () => void }) {
  return <motion.div className="drawer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}><motion.aside className="country-drawer" initial={{ x: 440 }} animate={{ x: 0 }} exit={{ x: 440 }} transition={{ type: "spring", damping: 30 }} onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button><p className="section-kicker">COUNTRY FIELD NOTES</p><span className="country-flag">{country.flag}</span><h2>{country.name}</h2><div className="country-code">{country.code} <i>·</i> {country.continent}</div><div className="country-status"><p>YOUR COUNTRY STATUS</p>{(["None", "Bucket list", "Visited"] as const).map((item) => <button key={item} className={status === item ? "selected" : ""} onClick={() => onStatus(item)}>{item === "Visited" && status === item ? <Check size={14} /> : null}{item}</button>)}</div><div className="drawer-section-title"><span>YOUR ADVENTURES HERE</span><span>{trips.length.toString().padStart(2, "0")}</span></div>{trips.map((trip) => <div key={trip.id} className="country-trip"><span className="country-trip-pin"><MapPin size={14} /></span><span><b>{trip.region}</b><small>{trip.date.slice(0, 4)} · {trip.status}</small></span><ArrowUpRight size={14} /></div>)}{trips.length === 0 && <p className="muted-copy">No expeditions pinned here just yet.</p>}<button className="button button-primary drawer-add" onClick={onAdd}><Plus size={16} /> Pin an adventure here</button><p className="offline-note"><span className="sync-dot" /> Country progress is saved on this device.</p></motion.aside></motion.div>;
}

function SettingsModal({ theme, onTheme, onClose, onExport, onRestore, onLoadSamples, onDelete }: { theme: string; onTheme: () => void; onClose: () => void; onExport: () => void; onRestore: () => void; onLoadSamples: () => void; onDelete: () => void }) {
  return <Modal onClose={onClose} className="settings-modal"><div className="modal-heading"><p className="section-kicker">MAKE IT YOURS</p><h2>Atlas settings</h2><p>Your atlas lives on this device and is available offline.</p></div><div className="settings-group"><div className="setting-item"><span><b>Appearance</b><small>Choose the light or night atlas</small></span><button className="setting-action" onClick={onTheme}>{theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}{theme === "dark" ? "Light" : "Dark"}</button></div><div className="setting-item"><span><b>Curated expeditions</b><small>Bring back the four India field notes</small></span><button className="setting-action" onClick={onLoadSamples}>Reload samples <ArrowRight size={14} /></button></div><div className="setting-item"><span><b>Export a backup</b><small>Download your adventures as JSON</small></span><button className="setting-action" onClick={onExport}>Export <ArrowDownToLine size={14} /></button></div><div className="setting-item"><span><b>Restore a backup</b><small>Merge a saved JSON atlas from another device</small></span><button className="setting-action" onClick={onRestore}>Choose file <ArrowUpRight size={14} /></button></div></div><div className="settings-danger"><div><b>Delete device data</b><small>Remove all local adventures and progress</small></div><button onClick={onDelete}><Trash2 size={14} /> Delete all</button></div><div className="modal-actions"><button className="button button-primary" onClick={onClose}>Done</button></div></Modal>;
}

function CategoryModal({ categories, onChange, onClose }: { categories: string[]; onChange: (categories: string[]) => void; onClose: () => void }) {
  const [value, setValue] = useState("");
  return <Modal onClose={onClose} className="settings-modal"><div className="modal-heading"><p className="section-kicker">LABEL THE WAY YOU WANDER</p><h2>Your travel categories</h2><p>Make a set of tags that feels like your kind of travel.</p></div><div className="category-edit-list">{categories.map((category) => <span key={category}>{category}<button aria-label={`Remove ${category}`} onClick={() => onChange(categories.filter((item) => item !== category))}><X size={13} /></button></span>)}</div><form className="add-category-form" onSubmit={(event) => { event.preventDefault(); const trimmed = value.trim(); if (trimmed && !categories.includes(trimmed)) onChange([...categories, trimmed]); setValue(""); }}><input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Add a category…" /><button className="button button-primary small"><Plus size={15} /> Add</button></form><div className="modal-actions"><button className="button button-primary" onClick={onClose}>Done</button></div></Modal>;
}

function ShareModal({ trips, visited, onClose }: { trips: Adventure[]; visited: number; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = 1200;
    canvas.height = 800;
    ctx.fillStyle = "#132431";
    ctx.fillRect(0, 0, 1200, 800);
    const gradient = ctx.createRadialGradient(870, 120, 10, 870, 120, 700);
    gradient.addColorStop(0, "rgba(181,77,43,.34)");
    gradient.addColorStop(1, "rgba(19,36,49,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1200, 800);
    ctx.fillStyle = "#c8a287";
    ctx.font = "500 22px monospace";
    ctx.fillText("T E R R A P U L S E   A T L A S", 82, 94);
    ctx.fillStyle = "#faf5ec";
    ctx.font = "600 68px Georgia";
    ctx.fillText("My world, in the making.", 82, 245);
    ctx.fillStyle = "#d5d9d3";
    ctx.font = "28px Arial";
    ctx.fillText(`${visited} countries visited   ·   ${trips.length} adventures saved`, 86, 316);
    ctx.fillStyle = "#dc8060";
    ctx.font = "500 20px monospace";
    trips.slice(0, 5).forEach((trip, index) => ctx.fillText(`${String(index + 1).padStart(2, "0")}   ${trip.region.toUpperCase()}  /  ${trip.country.toUpperCase()}`, 90, 430 + index * 48));
    ctx.fillStyle = "rgba(250,245,236,.56)";
    ctx.font = "18px monospace";
    ctx.fillText("A PERSONAL EXPEDITION ATLAS", 86, 730);
  }, [trips, visited]);
  const download = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const anchor = document.createElement("a");
    anchor.download = "terrapulse-share-card.png";
    anchor.href = canvas.toDataURL("image/png");
    anchor.click();
  };
  return <Modal onClose={onClose} className="share-modal"><div className="modal-heading"><p className="section-kicker">A POSTCARD FROM YOURSELF</p><h2>Your little world.</h2></div><canvas className="share-preview" ref={canvasRef} /><div className="modal-actions"><button className="button button-quiet" onClick={onClose}>Close</button><button className="button button-primary" onClick={download}><ArrowDownToLine size={15} /> Download card</button></div></Modal>;
}

function LegalPage({ deletion }: { deletion: boolean }) {
  return <main className="legal-page"><a className="brand legal-brand" href="/"><span className="brand-mark"><Compass size={19} /></span><span className="brand-name">terra<span>pulse</span><small>ATLAS</small></span></a><a className="legal-back" href="/"><ArrowLeft size={15} /> Back to your atlas</a><p className="eyebrow"><span className="eyebrow-line" /> TERRAPULSE ATLAS</p><h1>{deletion ? <>Your data. <em>Your choice.</em></> : <>Privacy, in <em>plain language.</em></>}</h1><p className="legal-lede">{deletion ? "You can clear the travel data TerraPulse Atlas stores on this device and, when enabled, in your signed-in cloud atlas." : "Your travel memories belong to you. The atlas works locally; cloud sync is optional and available only when Firebase is configured by the site owner."}</p><div className="legal-copy"><h2>{deletion ? "Delete your atlas data" : "What is stored"}</h2><p>{deletion ? "Open Settings from the main atlas, then choose “Delete all” to clear trips, country progress, and categories from this device and the signed-in Firestore atlas. You can also clear this site's data in your browser settings." : "Adventures, country progress, categories, and preferences are stored in browser storage. If Firebase is configured and you sign in with Google, the atlas also syncs those records to a Firestore space scoped to your account."}</p><h2>{deletion ? "Google sign-in account" : "Third-party services"}</h2><p>{deletion ? "Delete all removes expedition records but preserves the Firebase sign-in profile marker so deleted sample trips are never seeded again. To delete the Google/Firebase login itself, contact the site owner or remove the app from your Google account." : "Configured deployments may send place searches to Google Maps through the server proxy and request live ISS telemetry from an external data service. Google Maps credentials remain on the server. Fonts may load from Google Fonts when online; the app shell and local expedition art are cached for offline use."}</p><p className="legal-updated">LAST UPDATED · DECEMBER 2026</p></div><a className="button button-primary" href="/">Return to the atlas <ArrowRight size={15} /></a></main>;
}

function EmptyPrompt({ title, copy }: { title: string; copy: string }) {
  return <div className="empty-state"><Compass size={28} /><h3>{title}</h3><p>{copy}</p></div>;
}

function Modal({ children, onClose, className = "" }: { children: React.ReactNode; onClose: () => void; className?: string }) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><motion.section className={`modal-card ${className}`} initial={{ opacity: 0, y: 16, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }} transition={{ duration: .18 }} role="dialog" aria-modal="true">{children}<button className="modal-close" onClick={onClose} aria-label="Close dialog"><X size={18} /></button></motion.section></motion.div>;
}
