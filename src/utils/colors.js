const KNOWN = ['Ibuprofen', 'Paracetamol', 'Naproxen', 'Sumatriptan', 'Cetirizine', 'Omeprazole'];
export const MED_PALETTE = ['#12305A', '#0FA3A3', '#5B7DB1', '#6CCFC0', '#D9A441', '#8A97A8', '#B4533C', '#7A5CA8'];

export function medColor(name, all = []) {
  let i = KNOWN.indexOf(name);
  if (i < 0) {
    const extra = all.filter((m) => !KNOWN.includes(m)).sort();
    i = KNOWN.length + Math.max(0, extra.indexOf(name));
  }
  return MED_PALETTE[i % MED_PALETTE.length];
}

export const CHART = {
  navy: '#12305A',
  teal: '#0FA3A3',
  slate: '#8A97A8',
  grid: '#E1E6ED',
  axis: '#5A6679',
};
