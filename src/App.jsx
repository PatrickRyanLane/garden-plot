import React, { useState, useEffect, useRef } from 'react';
import { loadGarden, saveGarden, subscribeToGarden } from './storage.js';

// =====================================================================
// PLANT TYPE PALETTE
// Each plant has a "type" which controls its color on the map.
// Keeping this as a lookup object means we change colors in ONE place.
// =====================================================================
const PLANT_TYPES = {
  grass:     { color: '#b89968', label: 'Ornamental Grass' },
  perennial: { color: '#5a7a4a', label: 'Perennial' },
  annual:    { color: '#c2654e', label: 'Annual' },
  bulb:      { color: '#d4a358', label: 'Bulb' },
  shrub:     { color: '#3e5c36', label: 'Shrub' },
  veg:       { color: '#8b6f47', label: 'Vegetable' },
  herb:      { color: '#7a8c5c', label: 'Herb' },
  rock:      { color: '#6b6b5c', label: 'Rock / Feature' },
  other:     { color: '#8b7355', label: 'Other' },
};

// =====================================================================
// DEFAULT STATE — used the first time the app loads and the Supabase
// row doesn't exist yet. After the first save, this is replaced by
// whatever's in the database.
// =====================================================================
const DEFAULT_STATE = {
  plotName: 'Onondaga Park Plot',
  location: '43.0277° N, 76.1654° W',
  plotDiameter: 10,
  plants: [
    { id: 'p1', name: 'Feather Reed Grass', species: "Calamagrostis × acutiflora 'Karl Foerster' (probable)", x: 0, y: -10, size: 26, type: 'grass', status: 'existing', notes: 'Central focal point. Columnar habit, tan winter color persists into spring. ~4 ft wide.', plantedDate: null },
    { id: 'p2', name: 'Daffodils',      species: 'Narcissus sp.', x:  70, y: -45, size: 14, type: 'bulb',      status: 'existing', notes: 'Strap leaves visible post-bloom in May photos.', plantedDate: null },
    { id: 'p3', name: 'Daffodils',      species: 'Narcissus sp.', x: -65, y: -50, size: 14, type: 'bulb',      status: 'existing', notes: '', plantedDate: null },
    { id: 'p4', name: 'Daffodils',      species: 'Narcissus sp.', x: 100, y:  50, size: 12, type: 'bulb',      status: 'existing', notes: '', plantedDate: null },
    { id: 'p5', name: 'Daffodils',      species: 'Narcissus sp.', x: -70, y:  55, size: 12, type: 'bulb',      status: 'existing', notes: '', plantedDate: null },
    { id: 'p6', name: 'Daylilies (probable)', species: 'Hemerocallis sp.', x: -95, y:  15, size: 20, type: 'perennial', status: 'existing', notes: 'Fountain-shaped strappy leaves emerging — confirm in summer when blooms appear.', plantedDate: null },
    { id: 'p7', name: 'Daylilies (probable)', species: 'Hemerocallis sp.', x:  60, y:  70, size: 18, type: 'perennial', status: 'existing', notes: '', plantedDate: null },
    { id: 'p8', name: 'Yellow flower (ID?)', species: 'Unknown — small yellow blooms', x: 40, y: -55, size: 10, type: 'other', status: 'existing', notes: 'Small yellow flowering plant visible in NW and SE photos. Could be sedum, hawkweed, or a small wildflower.', plantedDate: null },
    { id: 'r1', name: 'Boulder',         species: 'Limestone', x: -35, y:  78, size: 18, type: 'rock', status: 'existing', notes: '', plantedDate: null },
    { id: 'r2', name: 'Boulder (large)', species: 'Limestone', x:  30, y:  88, size: 22, type: 'rock', status: 'existing', notes: '', plantedDate: null },
    { id: 'r3', name: 'Boulder',         species: 'Limestone', x:  95, y:  20, size: 14, type: 'rock', status: 'existing', notes: '', plantedDate: null },
    { id: 'r4', name: 'Boulder',         species: 'Limestone', x: -98, y: -25, size: 14, type: 'rock', status: 'existing', notes: '', plantedDate: null },
  ],
};

// How long to wait after the last edit before pushing to Supabase.
// This prevents the save loop from firing on every pixel of a drag.
const SAVE_DEBOUNCE_MS = 500;

// =====================================================================
// MAIN COMPONENT
// =====================================================================
export default function App() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [editingPlant, setEditingPlant] = useState(null);
  const [addCoords, setAddCoords] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [filter, setFilter] = useState('all');
  const [syncStatus, setSyncStatus] = useState('connecting'); // 'connecting' | 'live' | 'offline'

  // Zoom / pan / interaction state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [interaction, setInteraction] = useState(null);
  const svgRef = useRef(null);
  const pointersRef = useRef(new Map());
  const interactionRef = useRef(null);
  useEffect(() => { interactionRef.current = interaction; }, [interaction]);

  // ------------------------------------------------------------------
  // SUPABASE SYNC
  // ------------------------------------------------------------------
  // lastSyncedJsonRef holds the JSON we last *read from* or *wrote to*
  // Supabase. We use it to:
  //   (a) skip saves when state already matches what's in the DB, and
  //   (b) skip applying remote updates that we ourselves just sent.
  // Without this, the save → realtime echo → save loop never settles.
  const lastSyncedJsonRef = useRef(null);

  // 1) Initial load + realtime subscription
  useEffect(() => {
    let unsubscribe = null;

    (async () => {
      const data = await loadGarden();
      if (data) {
        setState(data);
        lastSyncedJsonRef.current = JSON.stringify(data);
      } else {
        // First run — push the defaults so the row exists for everyone.
        await saveGarden(DEFAULT_STATE);
        lastSyncedJsonRef.current = JSON.stringify(DEFAULT_STATE);
      }
      setLoaded(true);
      setSyncStatus('live');

      // Subscribe AFTER initial load so we don't race with it.
      unsubscribe = subscribeToGarden((newData) => {
        const json = JSON.stringify(newData);
        if (json === lastSyncedJsonRef.current) return; // it's our own echo, ignore
        lastSyncedJsonRef.current = json;
        setState(newData);
      });
    })();

    // Detect tab visibility / network changes to update sync indicator
    const onOnline = () => setSyncStatus('live');
    const onOffline = () => setSyncStatus('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      if (unsubscribe) unsubscribe();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // 2) Debounced save whenever state changes (after initial load)
  useEffect(() => {
    if (!loaded) return;
    const json = JSON.stringify(state);
    if (json === lastSyncedJsonRef.current) return; // unchanged, nothing to save

    const timer = setTimeout(() => {
      lastSyncedJsonRef.current = json;
      saveGarden(state);
    }, SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [state, loaded]);

  // ------------------------------------------------------------------
  // GEOMETRY
  // ------------------------------------------------------------------
  const PX_PER_FT = 25;
  const radius = (state.plotDiameter / 2) * PX_PER_FT;
  const padding = 70;
  const baseSize = radius * 2 + padding * 2;
  const baseMin = -radius - padding;

  const viewSize = baseSize / zoom;
  const viewMinX = baseMin / zoom + pan.x;
  const viewMinY = baseMin / zoom + pan.y;
  const viewBox = `${viewMinX} ${viewMinY} ${viewSize} ${viewSize}`;

  function screenToSvg(clientX, clientY) {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    return pt.matrixTransform(ctm.inverse());
  }

  function zoomAt(svgX, svgY, factor) {
    const newZoom = Math.max(0.5, Math.min(6, zoom * factor));
    if (newZoom === zoom) return;
    const oldMinX = baseMin / zoom + pan.x;
    const oldMinY = baseMin / zoom + pan.y;
    const newMinX = svgX - (svgX - oldMinX) * (zoom / newZoom);
    const newMinY = svgY - (svgY - oldMinY) * (zoom / newZoom);
    setZoom(newZoom);
    setPan({
      x: newMinX - baseMin / newZoom,
      y: newMinY - baseMin / newZoom,
    });
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  // ------------------------------------------------------------------
  // POINTER EVENT HANDLERS
  // ------------------------------------------------------------------
  const TAP_THRESHOLD = 5;

  function getMovedDistance(pointerId) {
    const p = pointersRef.current.get(pointerId);
    if (!p) return 0;
    const dx = p.clientX - p.startX;
    const dy = p.clientY - p.startY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function onPointerDown(e, plantId = null) {
    if (plantId) e.stopPropagation();
    const svg = svgRef.current;
    if (svg && svg.setPointerCapture) {
      try { svg.setPointerCapture(e.pointerId); } catch {}
    }

    pointersRef.current.set(e.pointerId, {
      clientX: e.clientX, clientY: e.clientY,
      startX: e.clientX, startY: e.clientY,
      onPlantId: plantId,
    });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dx = pts[1].clientX - pts[0].clientX;
      const dy = pts[1].clientY - pts[0].clientY;
      setInteraction({
        type: 'pinch',
        startDist: Math.sqrt(dx * dx + dy * dy),
        startZoom: zoom,
      });
      return;
    }

    if (plantId) {
      const plant = state.plants.find((p) => p.id === plantId);
      if (!plant) return;
      setInteraction({
        type: 'drag-plant',
        plantId,
        startPlantX: plant.x,
        startPlantY: plant.y,
        startSvg: screenToSvg(e.clientX, e.clientY),
      });
    } else {
      setInteraction({ type: 'maybe-pan', startPan: { ...pan } });
    }
  }

  function onPointerMove(e) {
    if (!pointersRef.current.has(e.pointerId)) return;
    const p = pointersRef.current.get(e.pointerId);
    p.clientX = e.clientX;
    p.clientY = e.clientY;

    const interaction = interactionRef.current;
    if (!interaction) return;

    if (interaction.type === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values()).slice(0, 2);
      const dx = pts[1].clientX - pts[0].clientX;
      const dy = pts[1].clientY - pts[0].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const factor = dist / interaction.startDist;
      const targetZoom = Math.max(0.5, Math.min(6, interaction.startZoom * factor));
      if (Math.abs(targetZoom - zoom) > 0.005) {
        const midX = (pts[0].clientX + pts[1].clientX) / 2;
        const midY = (pts[0].clientY + pts[1].clientY) / 2;
        const svgMid = screenToSvg(midX, midY);
        zoomAt(svgMid.x, svgMid.y, targetZoom / zoom);
      }
      return;
    }

    if (interaction.type === 'drag-plant') {
      if (getMovedDistance(e.pointerId) < TAP_THRESHOLD) return;
      const cur = screenToSvg(e.clientX, e.clientY);
      const newX = Math.round(interaction.startPlantX + (cur.x - interaction.startSvg.x));
      const newY = Math.round(interaction.startPlantY + (cur.y - interaction.startSvg.y));
      setState((s) => ({
        ...s,
        plants: s.plants.map((pl) =>
          pl.id === interaction.plantId ? { ...pl, x: newX, y: newY } : pl
        ),
      }));
      return;
    }

    if (interaction.type === 'maybe-pan' || interaction.type === 'pan') {
      const dist = getMovedDistance(e.pointerId);
      if (dist < TAP_THRESHOLD && interaction.type === 'maybe-pan') return;
      const pointer = pointersRef.current.get(e.pointerId);
      const ctm = svgRef.current?.getScreenCTM();
      const scale = ctm ? ctm.a : 1;
      const dx = (pointer.clientX - pointer.startX) / scale;
      const dy = (pointer.clientY - pointer.startY) / scale;
      setPan({
        x: interaction.startPan.x - dx,
        y: interaction.startPan.y - dy,
      });
      if (interaction.type === 'maybe-pan') {
        setInteraction({ ...interaction, type: 'pan' });
      }
    }
  }

  function onPointerUp(e) {
    const svg = svgRef.current;
    if (svg && svg.hasPointerCapture && svg.hasPointerCapture(e.pointerId)) {
      try { svg.releasePointerCapture(e.pointerId); } catch {}
    }

    const interaction = interactionRef.current;
    const pointer = pointersRef.current.get(e.pointerId);
    pointersRef.current.delete(e.pointerId);

    if (!interaction || !pointer) {
      setInteraction(null);
      return;
    }

    const moved = Math.sqrt(
      (pointer.clientX - pointer.startX) ** 2 +
      (pointer.clientY - pointer.startY) ** 2
    );

    if (interaction.type === 'drag-plant' && moved < TAP_THRESHOLD) {
      setSelectedId(interaction.plantId === selectedId ? null : interaction.plantId);
    } else if (interaction.type === 'maybe-pan' && moved < TAP_THRESHOLD) {
      if (selectedId) {
        setSelectedId(null);
      } else {
        const svgPt = screenToSvg(e.clientX, e.clientY);
        if (Math.sqrt(svgPt.x ** 2 + svgPt.y ** 2) <= radius - 5) {
          setEditingPlant({
            id: 'new-' + Date.now(),
            name: '', species: '',
            x: Math.round(svgPt.x), y: Math.round(svgPt.y),
            size: 16, type: 'perennial', status: 'new', notes: '',
            plantedDate: new Date().toISOString().slice(0, 10),
          });
          setAddCoords({ x: svgPt.x, y: svgPt.y });
        }
      }
    }

    if (pointersRef.current.size === 0) {
      setInteraction(null);
    } else if (interaction.type === 'pinch') {
      setInteraction(null);
    }
  }

  function onWheel(e) {
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    const svgPt = screenToSvg(e.clientX, e.clientY);
    zoomAt(svgPt.x, svgPt.y, factor);
  }

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handler = (e) => { e.preventDefault(); onWheel(e); };
    svg.addEventListener('wheel', handler, { passive: false });
    return () => svg.removeEventListener('wheel', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, pan, state.plotDiameter]);

  // ------------------------------------------------------------------
  // CRUD helpers
  // ------------------------------------------------------------------
  const savePlant = (plant) => {
    setState((s) => {
      const exists = s.plants.find((p) => p.id === plant.id);
      const plants = exists
        ? s.plants.map((p) => (p.id === plant.id ? plant : p))
        : [...s.plants, plant];
      return { ...s, plants };
    });
    setEditingPlant(null);
    setAddCoords(null);
  };

  const deletePlant = (id) => {
    setState((s) => ({ ...s, plants: s.plants.filter((p) => p.id !== id) }));
    setSelectedId(null);
    setEditingPlant(null);
  };

  const resetGarden = () => {
    if (confirm('Reset everything to the original plant list? This affects ALL teammates — their edits will be lost too.')) {
      setState(DEFAULT_STATE);
    }
  };

  const visiblePlants = state.plants.filter((p) =>
    filter === 'all' ? true : filter === p.type
  );

  const counts = state.plants.reduce((acc, p) => {
    acc[p.type] = (acc[p.type] || 0) + 1;
    return acc;
  }, {});

  const selected = state.plants.find((p) => p.id === selectedId);

  // ==================================================================
  // RENDER
  // ==================================================================
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700;9..144,800&family=Lora:ital,wght@0,400;0,500;0,600;1,400&display=swap');
        .font-display { font-family: 'Fraunces', Georgia, serif; font-optical-sizing: auto; }
        .font-body { font-family: 'Lora', Georgia, serif; }
        .parchment-bg {
          background-color: #f4ecd8;
          background-image:
            radial-gradient(at 20% 30%, rgba(180, 150, 100, 0.08) 0px, transparent 50%),
            radial-gradient(at 80% 70%, rgba(140, 100, 60, 0.06) 0px, transparent 50%),
            radial-gradient(at 50% 90%, rgba(100, 130, 80, 0.05) 0px, transparent 50%);
        }
        .ink-shadow { filter: drop-shadow(0 1px 0 rgba(60, 40, 20, 0.15)); }
      `}</style>

      <div className="font-body parchment-bg min-h-screen text-stone-800">
        {/* HEADER */}
        <header className="px-5 pt-8 pb-4 border-b border-stone-400/40">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs uppercase tracking-widest text-stone-600 font-medium">
                  Field Journal · No. 1
                </p>
                <SyncIndicator status={syncStatus} />
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-stone-900 leading-tight mt-1">
                {state.plotName}
              </h1>
              <p className="font-display italic text-stone-600 text-sm mt-1">
                {state.location} · ⌀ {state.plotDiameter} ft
              </p>
            </div>
            <button
              onClick={() => setShowSettings(true)}
              className="text-xs px-3 py-1.5 border border-stone-500/50 rounded-full hover:bg-stone-500/10 transition shrink-0"
            >
              ⚙ Edit
            </button>
          </div>
        </header>

        {/* MAP */}
        <section className="px-2 sm:px-5 py-4">
          <div className="relative bg-[#fbf6e9] border border-stone-400/60 rounded-lg overflow-hidden shadow-sm">
            <svg
              ref={svgRef}
              viewBox={viewBox}
              className="w-full h-auto block select-none"
              onPointerDown={(e) => onPointerDown(e)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              style={{
                aspectRatio: '1 / 1',
                touchAction: 'none',
                cursor: interaction?.type === 'pan' ? 'grabbing' : 'crosshair',
              }}
            >
              <defs>
                <pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse">
                  <path d="M 25 0 L 0 0 0 25" fill="none" stroke="#c9b88a" strokeWidth="0.3" opacity="0.4" />
                </pattern>
                <radialGradient id="bedGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#e8dcb8" stopOpacity="0.5" />
                  <stop offset="100%" stopColor="#d4c89c" stopOpacity="0.3" />
                </radialGradient>
              </defs>

              <rect
                x={-radius - padding * 4}
                y={-radius - padding * 4}
                width={(radius + padding * 4) * 2}
                height={(radius + padding * 4) * 2}
                fill="url(#grid)"
              />

              <circle
                cx={0} cy={0} r={radius}
                fill="url(#bedGrad)"
                stroke="#6b5733" strokeWidth="1.5"
                strokeDasharray="3 3"
              />

              {[
                { label: 'N',  x: 0,             y: -radius - 32 },
                { label: 'S',  x: 0,             y:  radius + 42 },
                { label: 'E',  x:  radius + 32,  y:  8 },
                { label: 'W',  x: -radius - 32,  y:  8 },
                { label: 'NE', x:  radius * 0.78,  y: -radius * 0.78 - 5 },
                { label: 'NW', x: -radius * 0.78,  y: -radius * 0.78 - 5 },
                { label: 'SE', x:  radius * 0.78,  y:  radius * 0.78 + 14 },
                { label: 'SW', x: -radius * 0.78,  y:  radius * 0.78 + 14 },
              ].map((d) => (
                <text
                  key={d.label} x={d.x} y={d.y}
                  textAnchor="middle"
                  className="font-display"
                  fontSize={d.label.length === 1 ? 22 : 14}
                  fill="#6b5733" fontWeight="600"
                  fontStyle={d.label.length === 2 ? 'italic' : 'normal'}
                >
                  {d.label}
                </text>
              ))}

              <g transform={`translate(${-radius + 5}, ${radius + 30})`}>
                <line x1="0" y1="0" x2={PX_PER_FT * 2} y2="0" stroke="#6b5733" strokeWidth="1" />
                <line x1="0" y1="-3" x2="0" y2="3" stroke="#6b5733" strokeWidth="1" />
                <line x1={PX_PER_FT} y1="-3" x2={PX_PER_FT} y2="3" stroke="#6b5733" strokeWidth="0.7" />
                <line x1={PX_PER_FT * 2} y1="-3" x2={PX_PER_FT * 2} y2="3" stroke="#6b5733" strokeWidth="1" />
                <text x={PX_PER_FT} y="14" textAnchor="middle" fontSize="10" fill="#6b5733" className="font-display italic">
                  2 ft
                </text>
              </g>

              {state.plants.map((p) => {
                const meta = PLANT_TYPES[p.type] || PLANT_TYPES.other;
                const isSelected = p.id === selectedId;
                const isNew = p.status === 'new';
                const isDragging = interaction?.type === 'drag-plant' && interaction.plantId === p.id;
                return (
                  <g
                    key={p.id}
                    transform={`translate(${p.x},${p.y})`}
                    onPointerDown={(e) => onPointerDown(e, p.id)}
                    style={{ cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }}
                    className="ink-shadow"
                    opacity={isDragging ? 0.85 : 1}
                  >
                    {p.type === 'rock' ? (
                      <polygon
                        points={makeRockPoints(p.size)}
                        fill={meta.color}
                        stroke="#3d3a32"
                        strokeWidth={isSelected || isDragging ? 2 : 1}
                        opacity={0.92}
                      />
                    ) : (
                      <circle
                        r={p.size}
                        fill={meta.color}
                        stroke={isNew ? '#2a3f1f' : '#3d3a32'}
                        strokeWidth={isSelected || isDragging ? 2.5 : 1}
                        strokeDasharray={isNew ? '3 2' : '0'}
                        opacity={0.78}
                      />
                    )}
                    {isSelected && !isDragging && (
                      <circle r={p.size + 6} fill="none" stroke="#2a3f1f" strokeWidth="1" strokeDasharray="2 2" />
                    )}
                    {isDragging && (
                      <circle r={p.size + 8} fill="none" stroke="#2a3f1f" strokeWidth="1.5" />
                    )}
                  </g>
                );
              })}

              {addCoords && (
                <circle cx={addCoords.x} cy={addCoords.y} r="8" fill="none" stroke="#2a3f1f" strokeWidth="2" strokeDasharray="3 2">
                  <animate attributeName="r" values="8;14;8" dur="1.5s" repeatCount="indefinite" />
                </circle>
              )}
            </svg>

            <div className="absolute top-2 right-2 flex flex-col gap-1 bg-[#fbf6e9]/90 border border-stone-400/60 rounded-md p-1 shadow-sm backdrop-blur-sm">
              <button onClick={() => zoomAt(0, 0, 1.3)} className="w-8 h-8 flex items-center justify-center text-stone-800 hover:bg-stone-500/10 rounded text-lg leading-none font-medium" aria-label="Zoom in">+</button>
              <button onClick={() => zoomAt(0, 0, 1 / 1.3)} className="w-8 h-8 flex items-center justify-center text-stone-800 hover:bg-stone-500/10 rounded text-lg leading-none font-medium" aria-label="Zoom out">−</button>
              <div className="h-px bg-stone-400/40 mx-1" />
              <button onClick={resetView} className="w-8 h-8 flex items-center justify-center text-stone-700 hover:bg-stone-500/10 rounded text-xs" aria-label="Reset view" title="Reset view">⌂</button>
            </div>

            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <div className="absolute bottom-2 left-2 text-xs text-stone-600 bg-[#fbf6e9]/80 px-2 py-1 rounded border border-stone-400/40 font-display italic">
                {(zoom * 100).toFixed(0)}%
              </div>
            )}

            <p className="absolute bottom-2 right-3 text-[10px] sm:text-xs italic text-stone-500 pointer-events-none max-w-[55%] text-right leading-tight">
              tap to add · drag plants to move · pinch or scroll to zoom
            </p>
          </div>
        </section>

        {selected && (
          <section className="px-5 pb-2">
            <div className="bg-[#fbf6e9] border border-stone-400/60 rounded-lg p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ background: PLANT_TYPES[selected.type]?.color }} />
                    <span className="text-xs uppercase tracking-wider text-stone-600">
                      {PLANT_TYPES[selected.type]?.label}
                    </span>
                    {selected.status === 'new' && (
                      <span className="text-[10px] uppercase tracking-wider text-green-800 bg-green-100 px-1.5 py-0.5 rounded">new</span>
                    )}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-stone-900">{selected.name || 'Untitled'}</h3>
                  {selected.species && <p className="font-display italic text-sm text-stone-600 mt-0.5">{selected.species}</p>}
                  {selected.plantedDate && <p className="text-xs text-stone-500 mt-1">Planted {selected.plantedDate}</p>}
                  {selected.notes && <p className="text-sm text-stone-700 mt-2 leading-relaxed">{selected.notes}</p>}
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <button onClick={() => setEditingPlant(selected)} className="text-xs px-3 py-1.5 bg-stone-800 text-amber-50 rounded hover:bg-stone-700 transition">Edit</button>
                  <button onClick={() => deletePlant(selected.id)} className="text-xs px-3 py-1.5 border border-red-700/40 text-red-800 rounded hover:bg-red-50 transition">Delete</button>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="px-5 py-3">
          <h2 className="font-display text-lg font-semibold text-stone-900 mb-2">Legend</h2>
          <div className="flex flex-wrap gap-1.5">
            <FilterChip active={filter === 'all'} onClick={() => setFilter('all')} color="#2a3f1f">
              All · {state.plants.length}
            </FilterChip>
            {Object.entries(PLANT_TYPES).map(([key, meta]) =>
              counts[key] ? (
                <FilterChip
                  key={key}
                  active={filter === key}
                  onClick={() => setFilter(filter === key ? 'all' : key)}
                  color={meta.color}
                >
                  {meta.label} · {counts[key]}
                </FilterChip>
              ) : null
            )}
          </div>
        </section>

        <section className="px-5 pb-24">
          <h2 className="font-display text-lg font-semibold text-stone-900 mb-2">
            Inventory{' '}
            <span className="font-body italic text-sm font-normal text-stone-600">
              ({visiblePlants.length} {visiblePlants.length === 1 ? 'entry' : 'entries'})
            </span>
          </h2>
          <ul className="divide-y divide-stone-400/40 border-y border-stone-400/40">
            {visiblePlants.map((p) => (
              <li
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`py-2.5 flex items-center gap-3 cursor-pointer transition ${p.id === selectedId ? 'bg-amber-100/40' : 'hover:bg-amber-50/40'}`}
              >
                <span className="inline-block w-3 h-3 rounded-full shrink-0" style={{ background: PLANT_TYPES[p.type]?.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-stone-900 truncate">{p.name || '(unnamed)'}</span>
                    {p.status === 'new' && (
                      <span className="text-[10px] uppercase tracking-wider text-green-800 bg-green-100 px-1.5 py-0.5 rounded shrink-0">new</span>
                    )}
                  </div>
                  {p.species && <p className="font-display italic text-xs text-stone-600 truncate">{p.species}</p>}
                </div>
                {p.plantedDate && <span className="text-xs text-stone-500 shrink-0">{p.plantedDate}</span>}
              </li>
            ))}
            {visiblePlants.length === 0 && (
              <li className="py-6 text-center text-stone-500 italic">No entries in this category.</li>
            )}
          </ul>

          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => {
                setEditingPlant({
                  id: 'new-' + Date.now(),
                  name: '', species: '', x: 0, y: 0, size: 16,
                  type: 'perennial', status: 'new', notes: '',
                  plantedDate: new Date().toISOString().slice(0, 10),
                });
              }}
              className="px-4 py-2 bg-stone-800 text-amber-50 rounded hover:bg-stone-700 transition text-sm"
            >
              + Add plant
            </button>
            <button
              onClick={resetGarden}
              className="px-4 py-2 border border-stone-500/50 text-stone-700 rounded hover:bg-stone-500/10 transition text-sm"
            >
              Reset to default
            </button>
          </div>

          <p className="text-xs text-stone-500 italic mt-8 leading-relaxed">
            This is a shared journal — everyone with the link sees and edits the same garden in real time.
            Changes from teammates appear automatically when their device is online.
            Plant IDs are best guesses from the May photos; update them as foliage matures.
          </p>
        </section>

        {editingPlant && (
          <PlantEditor
            plant={editingPlant}
            onSave={savePlant}
            onCancel={() => { setEditingPlant(null); setAddCoords(null); }}
            onDelete={() => deletePlant(editingPlant.id)}
            isNew={!state.plants.find((p) => p.id === editingPlant.id)}
          />
        )}

        {showSettings && (
          <SettingsEditor
            state={state}
            onSave={(updates) => {
              setState((s) => ({ ...s, ...updates }));
              setShowSettings(false);
            }}
            onCancel={() => setShowSettings(false)}
          />
        )}
      </div>
    </>
  );
}

// =====================================================================
// SyncIndicator — small dot + label showing realtime status
// =====================================================================
function SyncIndicator({ status }) {
  const config = {
    connecting: { color: 'bg-amber-500', label: 'connecting…', pulse: true },
    live:       { color: 'bg-green-600', label: 'live', pulse: false },
    offline:    { color: 'bg-stone-400', label: 'offline', pulse: false },
  }[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-stone-600">
      <span className="relative inline-flex">
        <span className={`inline-block w-1.5 h-1.5 rounded-full ${config.color}`} />
        {config.pulse && (
          <span className={`absolute inset-0 inline-block w-1.5 h-1.5 rounded-full ${config.color} animate-ping opacity-60`} />
        )}
      </span>
      {config.label}
    </span>
  );
}

// =====================================================================
// HELPERS & SUBCOMPONENTS
// =====================================================================
function makeRockPoints(size) {
  const pts = [];
  const sides = 7;
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    const wobble = 0.7 + ((i * 37) % 10) / 30;
    const r = size * wobble;
    pts.push(`${Math.cos(angle) * r},${Math.sin(angle) * r}`);
  }
  return pts.join(' ');
}

function FilterChip({ active, onClick, color, children }) {
  return (
    <button
      onClick={onClick}
      className={`text-xs px-2.5 py-1 rounded-full border transition flex items-center gap-1.5 ${
        active
          ? 'bg-stone-800 text-amber-50 border-stone-800'
          : 'bg-transparent text-stone-700 border-stone-400/60 hover:bg-stone-500/10'
      }`}
    >
      <span className="inline-block w-2 h-2 rounded-full" style={{ background: color }} />
      {children}
    </button>
  );
}

function PlantEditor({ plant, onSave, onCancel, onDelete, isNew }) {
  const [draft, setDraft] = useState(plant);
  const update = (key, val) => setDraft((d) => ({ ...d, [key]: val }));

  return (
    <div
      className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
      onClick={onCancel}
    >
      <div
        className="bg-[#fbf6e9] border border-stone-400/60 rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 border-b border-stone-400/40 flex items-center justify-between">
          <h3 className="font-display text-xl font-semibold text-stone-900">{isNew ? 'New plant' : 'Edit plant'}</h3>
          <button onClick={onCancel} className="text-stone-600 hover:text-stone-900 text-xl leading-none">×</button>
        </div>

        <div className="px-5 py-4 space-y-3">
          <Field label="Name">
            <input type="text" value={draft.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Daffodils" className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" />
          </Field>
          <Field label="Species (italicized in display)">
            <input type="text" value={draft.species} onChange={(e) => update('species', e.target.value)} placeholder="e.g. Narcissus 'Tête-à-tête'" className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 font-display italic focus:outline-none focus:border-stone-700" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select value={draft.type} onChange={(e) => update('type', e.target.value)} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700">
                {Object.entries(PLANT_TYPES).map(([key, meta]) => (
                  <option key={key} value={key}>{meta.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select value={draft.status} onChange={(e) => update('status', e.target.value)} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700">
                <option value="existing">Existing</option>
                <option value="new">New planting</option>
              </select>
            </Field>
          </div>
          <Field label="Planted date">
            <input type="date" value={draft.plantedDate || ''} onChange={(e) => update('plantedDate', e.target.value || null)} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="X"><input type="number" value={draft.x} onChange={(e) => update('x', Number(e.target.value))} className="w-full px-2 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" /></Field>
            <Field label="Y"><input type="number" value={draft.y} onChange={(e) => update('y', Number(e.target.value))} className="w-full px-2 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" /></Field>
            <Field label="Size"><input type="number" min="5" max="60" value={draft.size} onChange={(e) => update('size', Number(e.target.value))} className="w-full px-2 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" /></Field>
          </div>
          <Field label="Notes">
            <textarea value={draft.notes} onChange={(e) => update('notes', e.target.value)} rows={3} placeholder="Observations, care notes, source of seedling…" className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 resize-none focus:outline-none focus:border-stone-700" />
          </Field>
        </div>

        <div className="px-5 py-4 border-t border-stone-400/40 flex items-center justify-between gap-2">
          {!isNew && (
            <button onClick={onDelete} className="text-sm px-3 py-2 text-red-800 border border-red-700/40 rounded hover:bg-red-50 transition">Delete</button>
          )}
          <div className="flex gap-2 ml-auto">
            <button onClick={onCancel} className="text-sm px-4 py-2 border border-stone-400/60 text-stone-700 rounded hover:bg-stone-500/10 transition">Cancel</button>
            <button onClick={() => onSave(draft)} className="text-sm px-4 py-2 bg-stone-800 text-amber-50 rounded hover:bg-stone-700 transition">Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsEditor({ state, onSave, onCancel }) {
  const [draft, setDraft] = useState({
    plotName: state.plotName,
    location: state.location,
    plotDiameter: state.plotDiameter,
  });

  return (
    <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 p-0 sm:p-4" onClick={onCancel}>
      <div className="bg-[#fbf6e9] border border-stone-400/60 rounded-t-2xl sm:rounded-2xl w-full max-w-md shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-3 border-b border-stone-400/40 flex items-center justify-between">
          <h3 className="font-display text-xl font-semibold text-stone-900">Plot settings</h3>
          <button onClick={onCancel} className="text-stone-600 hover:text-stone-900 text-xl leading-none">×</button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <Field label="Plot name">
            <input type="text" value={draft.plotName} onChange={(e) => setDraft({ ...draft, plotName: e.target.value })} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" />
          </Field>
          <Field label="Location">
            <input type="text" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" />
          </Field>
          <Field label="Diameter (feet)">
            <input type="number" min="3" max="40" step="0.5" value={draft.plotDiameter} onChange={(e) => setDraft({ ...draft, plotDiameter: Number(e.target.value) })} className="w-full px-3 py-2 border border-stone-400/60 rounded bg-white/60 text-stone-900 focus:outline-none focus:border-stone-700" />
          </Field>
        </div>
        <div className="px-5 py-4 border-t border-stone-400/40 flex justify-end gap-2">
          <button onClick={onCancel} className="text-sm px-4 py-2 border border-stone-400/60 text-stone-700 rounded hover:bg-stone-500/10 transition">Cancel</button>
          <button onClick={() => onSave(draft)} className="text-sm px-4 py-2 bg-stone-800 text-amber-50 rounded hover:bg-stone-700 transition">Save</button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-wider text-stone-600 font-medium block mb-1">{label}</span>
      {children}
    </label>
  );
}
