export interface EqPreset {
  name: string;
  gains: number[];
}

export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const EQ_PRESETS: EqPreset[] = [
  { name: "Flat", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: "Bass Boost", gains: [8, 7, 5.5, 3, 1, 0, 0, 0.5, 1, 1.5] },
  { name: "Bass Cut", gains: [-6, -5, -3, -1, 0, 0, 0, 0, 0, 0] },
  { name: "Vocal", gains: [-3, -2, -1, 1, 3, 4.5, 4, 2, 0, -1] },
  { name: "Treble", gains: [0, 0, 0, 0, 0, 1, 2.5, 4.5, 6, 7] },
  { name: "Electronic", gains: [6, 5, 2, 0, -1.5, 1.5, 1, 3, 5, 6] },
  { name: "Rock", gains: [5, 3.5, 2.5, 1, -1, -1.5, 0.5, 3, 4.5, 5] },
  { name: "Jazz", gains: [3, 2, 1, 1.5, -1, -1, 0, 1.5, 2.5, 3] },
  { name: "Lo-Fi", gains: [4, 3, 1.5, 0, -2, -3, -3.5, -4, -5, -6] },
  { name: "Deep Space", gains: [7, 5, 2, 0, -2, -1, 1, 3.5, 5.5, 6.5] },
  { name: "Night Drive", gains: [5.5, 4, 1, -1, -2, 0, 1.5, 3, 4, 3] },
  { name: "Podcast", gains: [-4, -3, -1, 1, 2.5, 3.5, 3.5, 2, 0, -1] },
];
