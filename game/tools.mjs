const glyphs = {
  engage:'M14 2h4v5a10 10 0 0 1 7 7h5v4h-5a10 10 0 0 1-7 7v5h-4v-5a10 10 0 0 1-7-7H2v-4h5a10 10 0 0 1 7-7zM10 16a6 6 0 1 0 12 0 6 6 0 1 0-12 0',
  face:'M3 18 29 3 14 29l-2-10z',
  lamp:'M2 14h12l6-5v14l-6-5H2zM23 12l4-5 3 2-5 5zm0 8 4 5 3-2-5-5zm1-5h7v3h-7z',
  dispatch:'M4 26 9 3l15 19-9-1-3 7-4-1 3-8z',
  crew:'M5 13a11 11 0 0 1 22 0l3 3v2H2v-2zM7 20h18a9 9 0 0 1-18 0Z',
  foot:'M8 3h9v11l10 5v5H4v-7zM4 26h24v3H4z',
  cart:'M3 4h4v19h21v3H4zM9 7h18v6H9zm0 9h18v5H9zM5 27h5v4H5zm16 0h5v4h-5z',
  valve:'M14 5h4v12h-4zM5 3h22v5H5zM3 11l26 15V11L3 26z',
  seal:'M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28zm0 7a7 7 0 1 1 0 14 7 7 0 1 1 0-14z',
  power:'M15 2h12l-9 12h8L8 31l5-13H6z',
  fan:'M13 14Q4 3 16 2q11 0 3 12 14-4 10 7-4 10-12-2-5 14-13 6-7-9 9-11Z',
  vent:'M3 3h26v26H3zM7 8v3h18V8zm0 7v3h18v-3zm0 7v3h18v-3z',
  filter:'M2 4h28v24H2zm4 4v16h3V8zm6 0v16h3V8zm6 0v16h3V8zm6 0v16h2V8z',
  clamp:'M3 5h26v5H3zm2 7h5v8H5zm17 0h5v8h-5zM3 22h26v5H3zm10-10h6v8h-6z',
  zone:'M2 3h28v26H2zm4 4v18h20V7zm1 9 3-3 4 4 8-8 3 3-11 11z',
  release:'M3 4h26v24H3zm5 4v16h16V8zm5 3h6v10h-6z',
  bypass:'M3 5h23l-5-5h5l6 7-6 7h-5l5-5H3zm26 18H6l5-5H6l-6 7 6 7h5l-5-5h23z',
  grid:'M3 3h10v10H3zm16 0h10v10H19zM3 19h10v10H3zm16 0h10v10H19zm-5-5h4v4h-4z',
  suppress:'M14 2h4v5h6v5H8V7h6zM8 14l4 1-7 12-3-2zm6 2h4v14h-4zm6-1 4-1 6 11-3 2z',
  pump:'M3 11h6a9 9 0 0 1 15 0h5v9h-5a9 9 0 0 1-15 0H3zm10 0v10l8-5z',
  next:'M3 13h15V6l11 10-11 10v-7H3z',
  again:'M11 4a13 13 0 1 1-8 14h5a8 8 0 1 0 5-9l3 5H3V1l4 6z',
  busy:'M5 2h22v5l-8 9 8 9v5H5v-5l8-9-8-9z',
};

export function toolIcon(choice) {
  const tool=Object.hasOwn(glyphs,choice)?choice:
    ['valve','seal','fan','vent','pump','suppress','clamp','zone','release','filter','bypass'].find(key=>choice.toLowerCase().includes(key)) ?? 'power';
  const color=({cart:'#ff7961',power:'#ffcf36',foot:'#72ead1',fan:'#75caff',valve:'#66e0c8'})[tool]??'#dfebee';
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path fill-rule="evenodd" fill="${color}" stroke="#101f2d" stroke-width="1.4" d="${glyphs[tool]}"/></svg>`;
}
