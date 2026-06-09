import L from 'leaflet'

export type MapIconKind = 'truck' | 'motorcycle' | 'van' | 'pin'

export function markerIcon(kind: MapIconKind, angleDeg: number, active = false, markerColor?: string) {
  const size = active ? 24 : 20
  const color = markerColor || (active ? '#111827' : '#1f2937')
  const glyph =
    kind === 'motorcycle'
      ? '<path d="M5 16a2.5 2.5 0 1 0 0.01 0ZM18 16a2.5 2.5 0 1 0 0.01 0ZM7 8h4l2 3h2.6a2.5 2.5 0 0 1 2.4 2h-1.8a1 1 0 0 0-1 1h-2.6l-1.8-3H7V8Z" fill="white"/>'
      : kind === 'van'
        ? '<path d="M3 9h11l4 4v4h-2a2 2 0 1 1-4 0H9a2 2 0 1 1-4 0H3V9Zm11 1v3h3.2l-2.2-3H14Z" fill="white"/>'
        : kind === 'pin'
          ? '<path d="M12 3a6 6 0 0 1 6 6c0 4.4-6 12-6 12S6 13.4 6 9a6 6 0 0 1 6-6Zm0 8.5A2.5 2.5 0 1 0 12 6a2.5 2.5 0 0 0 0 5.5Z" fill="white"/>'
          : '<path d="M3 11h13l2 2v4h-1.8a2.2 2.2 0 1 1-4.4 0H9.2a2.2 2.2 0 1 1-4.4 0H3v-6Zm12 0V8a2 2 0 0 0-2-2H8v5h7Z" fill="white"/>'
  return L.divIcon({
    className: '',
    html: `<div style="transform:rotate(${angleDeg.toFixed(1)}deg);width:${size}px;height:${size}px;display:grid;place-items:center;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))">
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="12" r="11" fill="${color}" stroke="#ffffff" stroke-width="2"/>
        ${glyph}
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}
