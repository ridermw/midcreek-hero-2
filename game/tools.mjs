const glyphs = {
  dispatch:'M4 26 9 3l15 19-9-1-3 7-4-1 3-8z',
  crew:'M5 13a11 11 0 0 1 22 0l3 3v2H2v-2zM7 20h18a9 9 0 0 1-18 0Z',
  foot:'M8 3h9v11l10 5v5H4v-7zM4 26h24v3H4z',
  cart:'M3 4h4v19h21v3H4zM9 7h18v6H9zm0 9h18v5H9zM5 27h5v4H5zm16 0h5v4h-5z',
  valve:'M14 5h4v12h-4zM5 3h22v5H5zM3 11l26 15V11L3 26z',
  seal:'M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28zm0 7a7 7 0 1 1 0 14 7 7 0 1 1 0-14z',
  power:'M15 2h12l-9 12h8L8 31l5-13H6z',
  fan:'M13 14Q4 3 16 2q11 0 3 12 14-4 10 7-4 10-12-2-5 14-13 6-7-9 9-11Z',
  vent:'M3 3h26v26H3zM7 8v3h18V8zm0 7v3h18v-3zm0 7v3h18v-3z',
  suppress:'M14 2h4v5h6v5H8V7h6zM8 14l4 1-7 12-3-2zm6 2h4v14h-4zm6-1 4-1 6 11-3 2z',
  pump:'M3 11h6a9 9 0 0 1 15 0h5v9h-5a9 9 0 0 1-15 0H3zm10 0v10l8-5z',
  next:'M3 13h15V6l11 10-11 10v-7H3z',
  again:'M11 4a13 13 0 1 1-8 14h5a8 8 0 1 0 5-9l3 5H3V1l4 6z',
  busy:'M5 2h22v5l-8 9 8 9v5H5v-5l8-9-8-9z',
};

export function toolIcon(choice) {
  const tool=Object.hasOwn(glyphs,choice)?choice:
    ['valve','seal','fan','vent','pump','suppress'].find(key=>choice.toLowerCase().includes(key)) ?? 'power';
  const color=({cart:'#ff7961',power:'#ffcf36',foot:'#72ead1',fan:'#75caff',valve:'#66e0c8'})[tool]??'#dfebee';
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill-rule="evenodd" fill="${color}" stroke="#101f2d" stroke-width="1.4" d="${glyphs[tool]}"/></svg>`;
}
