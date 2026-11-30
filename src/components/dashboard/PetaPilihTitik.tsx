import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { divIcon } from 'leaflet';

/**
 * Peta kecil untuk memilih titik lokasi kejadian. Dimuat malas dari
 * PemilihKoordinat supaya Leaflet (±180 kB) tidak ikut di bundel dashboard
 * selama pengguna belum membuka pemilih ini.
 *
 * Koordinat di sini tetap data simulasi: tidak ada GPS, tidak ada posisi
 * perangkat. Yang dipilih adalah lokasi kejadian yang diketik operator.
 */

const ikonTitik = divIcon({
  className: '',
  html: '<span style="display:block;width:16px;height:16px;border:2px solid var(--color-ink);background:var(--color-priority-tinggi)"></span>',
  iconSize: [16, 16],
});

function PenangkapKlik({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (e) => onPick(e.latlng.lat, e.latlng.lng),
  });
  return null;
}

/** Geser peta hanya kalau titik baru berada di luar tampilan, supaya klik tidak memicu lompatan. */
function IkutiTitik({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    try {
      if (!map.getBounds().contains([lat, lng])) map.setView([lat, lng], map.getZoom());
    } catch {
      // Peta belum siap (kontainer belum berukuran); posisi awal sudah benar.
    }
  }, [lat, lng, map]);
  return null;
}

export default function PetaPilihTitik({
  lat,
  lng,
  onPick,
}: {
  lat: number;
  lng: number;
  onPick: (lat: number, lng: number) => void;
}) {
  return (
    <MapContainer
      center={[lat, lng]}
      zoom={13}
      scrollWheelZoom={false}
      className="h-full w-full"
      aria-label="Peta pemilih lokasi kejadian"
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <PenangkapKlik onPick={onPick} />
      <IkutiTitik lat={lat} lng={lng} />
      <Marker position={[lat, lng]} icon={ikonTitik} />
    </MapContainer>
  );
}
