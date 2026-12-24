// Zentrale Konstanten der Sporthalle (alle Maße in Metern)
export const HALL = {
  L: 44,            // Innenlänge der Halle (x)
  W: 24,            // Innenbreite (z)
  H: 8.5,           // Deckenhöhe
  court: { L: 40, W: 20 },   // Handballfeld exakt 40 x 20 m, mittig
  wallZ: -12,       // Nordwand mit den Geräteraum-Toren
  garageDepth: 14,
  garageW: 11.4,    // Innenbreite der Geräteräume
  garageH: 3.4,
  doorW: 6,
  doorH: 3.0,
  garageX: [-13, 0, 13],
};

export const LINE_COLORS = {
  handball: '#f0c20a', // Handball / Futsal
  volley: '#1f55c9',
  basket: '#d02a2a',
  badminton: '#1f9a45',
};

export const BALLS = {
  handball:   { r: 0.095, m: 0.425, rest: 0.74, label: 'Handball' },
  volleyball: { r: 0.105, m: 0.270, rest: 0.68, label: 'Volleyball' },
  basketball: { r: 0.120, m: 0.620, rest: 0.82, label: 'Basketball' },
  football:   { r: 0.110, m: 0.430, rest: 0.62, label: 'Fußball' },
  medizinball:   { r: 0.140, m: 3.0, rest: 0.12, pow: 0.55, big: true, label: 'Medizinball' },
  gymnastikball: { r: 0.300, m: 1.1, rest: 0.74, pow: 0.6, big: true, label: 'Gymnastikball' },
};

export const PLAYER = {
  eye: 1.65,
  walk: 2.5,
  run: 5.0,
  jump: 4.4,
  jumpSoft: 5.6,
  jumpSoftMax: 7.0,
  reach: 2.7,
  stepMax: 0.4,
};

// Grafikstufen: pr = max. Pixelverhältnis, shadow = Schattenkarte (0 = aus), aa = Kantenglättung, lights = zusätzliche Punktlichter,
// hair = Haarschichten der Figuren, refl = Auflösung der Bodenspiegelung (0 = aus), day = Schattenkarte der Sonne (0 = keine Sonne), dayLive = Sonnenschatten bewegen sich mit, beams = Lichtstrahlen + Staub
export const QUALITY = {
  low:    { label: 'Niedrig', pr: 1,   shadow: 0,    aa: false, lights: false, env: 0.6, hair: 7, refl: 0, day: 0, dayLive: false, beams: false },
  medium: { label: 'Mittel',  pr: 1.5, shadow: 1024, aa: true,  lights: true,  env: 0.6, hair: 11, refl: 0.35, day: 1024, dayLive: false, beams: false },
  high:   { label: 'Hoch',    pr: 2,   shadow: 2048, aa: true,  lights: true,  env: 0.6, hair: 16, refl: 0.5, day: 4096, dayLive: true, beams: true },
};
