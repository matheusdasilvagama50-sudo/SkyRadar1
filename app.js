
const $ = s => document.querySelector(s);

let map;
let aircraft = [];
let center = { lat: -23.5505, lon: -46.6333 };
let userLocation = null;
let selected = null;
let password = sessionStorage.getItem("skyradar_password") || "";
let cameraStream = null;
let heading = null;
let pitch = null;
let orientationHandler = null;
let arTimer = null;
let animationFrame = null;

const markers = new Map();
const trails = new Map();
const motion = new Map();

let routeLayer = null;
let userMarker = null;

const routeCache = new Map();
const photoCache = new Map();
const trailHistory = new Map();

const POLL_INTERVAL = 10000;
const ANIMATION_DURATION = 9000;
const MAX_TRAIL_POINTS = 120;

const airlineByPrefix = {
 LAN:"LATAM Airlines",TAM:"LATAM Airlines",LTG:"LATAM Cargo",
 GLO:"GOL Linhas Aéreas",AZU:"Azul Linhas Aéreas",
 ONE:"LATAM Airlines",AVA:"Avianca",ARE:"Avianca Ecuador",
 ARG:"Aerolíneas Argentinas",JES:"Jetsmart",JAT:"JetSMART",
 SKR:"Sky Airline",LPE:"LATAM Peru",LNE:"LATAM Ecuador",
 VIV:"Viva Aerobus",VOI:"Volaris",AMX:"Aeromexico",
 CMP:"Copa Airlines",ACA:"Air Canada",WJA:"WestJet",
 DAL:"Delta Air Lines",UAL:"United Airlines",AAL:"American Airlines",
 SWA:"Southwest Airlines",JBU:"JetBlue",ASA:"Alaska Airlines",
 FFT:"Frontier Airlines",NKS:"Spirit Airlines",BAW:"British Airways",
 IBE:"Iberia",VLG:"Vueling",AEA:"Air Europa",TAP:"TAP Air Portugal",
 AFR:"Air France",KLM:"KLM",DLH:"Lufthansa",EWG:"Eurowings",
 SWR:"Swiss International Air Lines",AUA:"Austrian Airlines",
 SAS:"Scandinavian Airlines",FIN:"Finnair",LOT:"LOT Polish Airlines",
 THY:"Turkish Airlines",PGT:"Pegasus Airlines",RYR:"Ryanair",
 EZY:"easyJet",WZZ:"Wizz Air",TUI:"TUI Airways",CFG:"Condor",
 UAE:"Emirates",QTR:"Qatar Airways",ETD:"Etihad Airways",
 SVA:"Saudia",GFA:"Gulf Air",OMA:"Oman Air",FDB:"flydubai",
 ABY:"Air Arabia",ELY:"EL AL",ETH:"Ethiopian Airlines",
 KQA:"Kenya Airways",SAA:"South African Airways",RWD:"RwandAir",
 MSR:"EgyptAir",RAM:"Royal Air Maroc",SIA:"Singapore Airlines",
 THA:"Thai Airways",CPA:"Cathay Pacific",JAL:"Japan Airlines",
 ANA:"All Nippon Airways",KAL:"Korean Air",AAR:"Asiana Airlines",
 CCA:"Air China",CES:"China Eastern",CSN:"China Southern",
 CHH:"Hainan Airlines",EVA:"EVA Air",CAL:"China Airlines",
 QFA:"Qantas",JST:"Jetstar",VOZ:"Virgin Australia",
 ANZ:"Air New Zealand",MAS:"Malaysia Airlines",GIA:"Garuda Indonesia",
 PAL:"Philippine Airlines",VIR:"Virgin Atlantic",FDX:"FedEx Express",
 UPS:"UPS Airlines",GTI:"Atlas Air",ABW:"AirBridgeCargo",
 CMB:"Cambodia Airways",CLX:"Cargolux",BOX:"AeroLogic",
 DHL:"DHL Aviation",TAY:"TNT Airways",BCS:"European Air Transport",
 ICE:"Icelandair",WIF:"Widerøe",NOZ:"Norwegian Air Shuttle",
 TAR:"Tunisair",AIC:"Air India",IGO:"IndiGo",SEJ:"SpiceJet",
 AXB:"Air India Express",BTI:"airBaltic",BEL:"Brussels Airlines",
 SXS:"SunExpress",TVF:"Transavia France",TRA:"Transavia"
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function apiHeaders() {
  return password ? { "x-site-password": password } : {};
}

async function api(url) {
  const r = await fetch(url, {
    headers: apiHeaders(),
    cache: "no-store"
  });

  const d = await r.json();

  if (!r.ok) {
    throw new Error(d.error || `Erro ${r.status}`);
  }

  return d;
}

function setStatus(t) {
  $("#statusText").textContent = t;
}

function initMap() {
  map = L.map("map").setView([center.lat, center.lon], 5);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);
}

function planeIcon(a) {
  const rot = Number.isFinite(a.track) ? a.track : 0;

  return L.divIcon({
    className: "plane-marker",
    html: `<div style="
      width:32px;
      height:32px;
      border-radius:50%;
      background:#10283d;
      border:1px solid #55d8d0;
      display:grid;
      place-items:center;
      color:#7ce5df;
      font-size:18px;
      transform:rotate(${rot}deg);
      box-shadow:0 2px 10px #0008
    ">✈</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}

function updatePlaneIcon(a) {
  const marker = markers.get(a.hex);
  if (marker) marker.setIcon(planeIcon(a));
}

function aircraftId(a) {
  return a.hex || a.callsign || `${a.lat}:${a.lon}`;
}

function clearFlightRoute() {
  if (routeLayer && map) {
    map.removeLayer(routeLayer);
  }

  routeLayer = null;
}

function clearMarkers() {
  markers.forEach(m => map.removeLayer(m));
  trails.forEach(t => map.removeLayer(t));

  markers.clear();
  trails.clear();
  motion.clear();
  trailHistory.clear();

  clearFlightRoute();
}

function updateTrail(a) {
  const id = aircraftId(a);

  if (!trailHistory.has(id)) {
    trailHistory.set(id, []);
  }

  const history = trailHistory.get(id);
  const last = history[history.length - 1];

  if (last) {
    const distance = haversine(
      last.lat, last.lon, a.lat, a.lon
    );

    // Evita acumular pequenas oscilações do sinal GPS.
    if (distance < 0.08) return;
  }

  history.push({
    lat: a.lat,
    lon: a.lon,
    time: Date.now()
  });

  while (history.length > MAX_TRAIL_POINTS) {
    history.shift();
  }

  let line = trails.get(id);

  if (!line) {
    line = L.polyline([], {
      color: "#42d8d0",
      weight: 3,
      opacity: 0.8,
      smoothFactor: 1.5
    }).addTo(map);

    trails.set(id, line);
  }

  line.setLatLngs(history.map(p => [p.lat, p.lon]));
}

function renderMap() {
  if (!map) return;

  const currentIds = new Set();

  aircraft.forEach(a => {
    if (!Number.isFinite(a.lat) || !Number.isFinite(a.lon)) return;

    const id = aircraftId(a);
    currentIds.add(id);

    const existing = markers.get(id);

    if (existing) {
      const oldPosition = existing.getLatLng();

      motion.set(id, {
        from: {
          lat: oldPosition.lat,
          lon: oldPosition.lng
        },
        to: {
          lat: a.lat,
          lon: a.lon
        },
        start: performance.now(),
        duration: ANIMATION_DURATION
      });

      existing.setIcon(planeIcon(a));
    } else {
      const marker = L.marker([a.lat, a.lon], {
        icon: planeIcon(a)
      }).addTo(map);

      marker.on("click", () => {
        const latest = aircraft.find(x => aircraftId(x) === id);
        if (latest) showDetails(latest);
      });

      markers.set(id, marker);
      motion.delete(id);
    }

    updateTrail(a);
  });

  // Remove aeronaves que deixaram de aparecer na consulta.
  for (const [id, marker] of markers) {
    if (!currentIds.has(id)) {
      map.removeLayer(marker);
      markers.delete(id);
      motion.delete(id);

      const line = trails.get(id);
      if (line) map.removeLayer(line);

      trails.delete(id);
      trailHistory.delete(id);
    }
  }

  startAnimation();
}

function startAnimation() {
  if (animationFrame !== null) return;

  function animate(now) {
    let moving = false;

    for (const [id, data] of motion) {
      const marker = markers.get(id);
      if (!marker) {
        motion.delete(id);
        continue;
      }

      const progress = Math.min(
        1,
        (now - data.start) / data.duration
      );

      // Suavização da movimentação.
      const eased = progress * progress * (3 - 2 * progress);

      const lat = data.from.lat +
        (data.to.lat - data.from.lat) * eased;

      const lon = data.from.lon +
        (data.to.lon - data.from.lon) * eased;

      marker.setLatLng([lat, lon]);

      if (progress >= 1) {
        marker.setLatLng([data.to.lat, data.to.lon]);
        motion.delete(id);
      } else {
        moving = true;
      }
    }

    if (moving) {
      animationFrame = requestAnimationFrame(animate);
    } else {
      animationFrame = null;
    }
  }

  animationFrame = requestAnimationFrame(animate);
}

function fmtAlt(a) {
  return a.altitude === "ground"
    ? "No solo"
    : a.altitude == null
      ? "Não disponível"
      : `${Number(a.altitude).toLocaleString("pt-BR")} pés`;
}

function kmh(a) {
  return a.speed == null
    ? "Não disponível"
    : `${Math.round(a.speed * 1.852).toLocaleString("pt-BR")} km/h`;
}

function flightPhase(a) {
  const speed = Number.isFinite(a.speed) ? a.speed * 1.852 : null;

  const alt = a.altitude === "ground"
    ? 0
    : Number.isFinite(a.altitude)
      ? a.altitude
      : Number.isFinite(a.altitudeGeom)
        ? a.altitudeGeom
        : null;

  const vr = Number.isFinite(a.verticalRate) ? a.verticalRate : null;

  if (a.onGround || a.altitude === "ground" || alt === 0) {
    if (speed === null || speed < 8) {
      return { label: "Parado no solo", kind: "ground" };
    }

    if (speed < 90) {
      return { label: "Taxiando", kind: "taxi" };
    }

    return { label: "Corrida de decolagem provável", kind: "takeoff" };
  }

  if (alt !== null && alt < 2500 && speed !== null && speed > 90) {
    if (vr !== null && vr > 250) {
      return { label: "Decolando / subindo", kind: "takeoff" };
    }

    if (vr !== null && vr < -250) {
      return { label: "Aproximação para pouso", kind: "landing" };
    }

    if (vr !== null && Math.abs(vr) <= 250) {
      return { label: "Baixa altitude", kind: "low" };
    }
  }

  if (vr !== null && vr > 250) {
    return { label: "Subindo", kind: "climb" };
  }

  if (vr !== null && vr < -250) {
    return { label: "Descendo", kind: "descent" };
  }

  if (speed !== null && speed < 60) {
    return { label: "Velocidade baixa — fase incerta", kind: "uncertain" };
  }

  return { label: "Em voo", kind: "cruise" };
}

function phaseBadge(a) {
  const p = flightPhase(a);
  return `<span class="phase-badge phase-${p.kind}">${p.label}</span>`;
}

function haversine(a, b, c, d) {
  const r = Math.PI / 180;
  const dl = (c - a) * r;
  const dn = (d - b) * r;

  const x =
    Math.sin(dl / 2) ** 2 +
    Math.cos(a * r) * Math.cos(c * r) *
    Math.sin(dn / 2) ** 2;

  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function distKm(a) {
  return haversine(center.lat, center.lon, a.lat, a.lon);
}

function devicePitchFromOrientation(e) {
  if (!Number.isFinite(e.beta)) return null;

  const screenAngle =
    screen.orientation &&
    typeof screen.orientation.angle === "number"
      ? screen.orientation.angle
      : typeof window.orientation === "number"
        ? window.orientation
        : 0;

  let raw;

  if (Math.abs(screenAngle) === 90 && Number.isFinite(e.gamma)) {
    raw = screenAngle === 90 ? -e.gamma : e.gamma;
  } else {
    raw = e.beta - 90;
  }

  return Math.max(-90, Math.min(90, raw));
}

function elevationDeg(a) {
  const altFt = a.altitude === "ground"
    ? 0
    : Number.isFinite(a.altitude)
      ? a.altitude
      : Number.isFinite(a.altitudeGeom)
        ? a.altitudeGeom
        : null;

  if (altFt === null) return null;

  const altM = altFt * 0.3048;
  const distM = distKm(a) * 1000;

  if (distM < 30) return 90;

  return Math.atan2(altM, distM) * 180 / Math.PI;
}

function airlineGuess(a) {
  if (a.airlineResolved) return a.airlineResolved;

  const cs = (a.callsign || "").replace(/[^A-Z]/g, "").toUpperCase();

  for (const n of [3, 2]) {
    const p = cs.slice(0, n);
    if (airlineByPrefix[p]) return airlineByPrefix[p];
  }

  return "Companhia não identificada";
}

function airlineInitials(name) {
  if (!name || name === "Companhia não identificada") return "✈";

  return name.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(x => x[0])
    .join("")
    .toUpperCase();
}

function renderList() {
  const list = $("#aircraftList");

  $("#totalCount").textContent = aircraft.length.toLocaleString("pt-BR");
  $("#listCount").textContent = aircraft.length;

  const arr = [...aircraft].sort((a, b) => distKm(a) - distKm(b));

  if (!arr.length) {
    list.innerHTML = `
      <div class="empty-state">
        <span>✈</span>
        <b>Nenhuma aeronave encontrada</b>
        <p>Tente outra região ou pesquisa.</p>
      </div>`;
    return;
  }

  list.innerHTML = arr.slice(0, 100).map(a => {
    const company = airlineGuess(a);

    return `
      <button class="aircraft-item" data-hex="${esc(a.hex)}">
        <span class="plane-thumb-wrap">
          <span class="plane-thumb-fallback">✈</span>
          <img class="plane-thumb-photo"
            data-photo-hex="${esc(a.hex)}"
            alt="Foto de ${esc(a.type || "aeronave")}"
            loading="lazy">
        </span>

        <span class="aircraft-info">
          <b>${esc(company)}</b>
          <small>
            ${esc(a.callsign || a.registration || a.hex || "Voo sem identificação")}
            · ${esc(a.type || "Modelo não informado")}
            · ${esc(a.registration || "Matrícula indisponível")}
          </small>
        </span>

        <span class="aircraft-speed">
          ${a.speed == null ? "—" : kmh(a)}
          ${phaseBadge(a)}
        </span>
      </button>`;
  }).join("");

  list.querySelectorAll(".aircraft-item").forEach(el => {
    el.addEventListener("click", () => {
      const a = aircraft.find(x => x.hex === el.dataset.hex);
      if (a) showDetails(a);
    });
  });

  hydratePhotoImages(list);
  resolveAirlines(arr.slice(0, 35));
}

async function resolveAirlines(items) {
  const pending = items.filter(a =>
    !a.airlineResolved &&
    airlineGuess(a) === "Companhia não identificada" &&
    a.callsign &&
    !a.airlineLookupStarted
  );

  pending.forEach(a => a.airlineLookupStarted = true);

  if (!pending.length) return;

  await Promise.all(pending.map(async a => {
    const r = await getRoute(a);
    const name = r?.airline?.name || r?.airline?.name_english;

    if (name) a.airlineResolved = String(name);
  }));

  if (pending.some(a => a.airlineResolved)) renderList();
}

async function loadArea(
  lat = center.lat,
  lon = center.lon,
  zoom = 7,
  moveMap = true
) {
  center = { lat, lon };

  setStatus("Consultando aeronaves nesta região…");
  $("#lastUpdate").textContent = "Atualizando…";

  try {
    const d = await api(
      `/api/aircraft?lat=${lat}&lon=${lon}&radius=100`
    );

    aircraft = d.aircraft || [];

    renderMap();
    renderList();

    if (moveMap) {
      map.setView([lat, lon], zoom);
    }

    $("#lastUpdate").textContent =
      `Atualizado ${new Date().toLocaleTimeString("pt-BR")}`;

    setStatus(
      `${d.total || aircraft.length} aeronaves recebidas pela fonte ADS-B.`
    );

    if (selected) {
      selected = aircraft.find(a => a.hex === selected.hex) || null;
    }

  } catch (e) {
    setStatus(e.message);

    if (e.message.includes("Senha")) {
      $("#passwordModal").classList.remove("hidden");
    }
  }
}

function locate() {
  if (!navigator.geolocation) {
    setStatus("Este navegador não oferece geolocalização.");
    return;
  }

  setStatus("Aguardando permissão de localização…");

  navigator.geolocation.getCurrentPosition(
    p => {
      userLocation = {
        lat: p.coords.latitude,
        lon: p.coords.longitude
      };

      center = userLocation;

      if (userMarker) map.removeLayer(userMarker);

      userMarker = L.circleMarker(
        [center.lat, center.lon],
        {
          radius: 7,
          color: "#fff",
          weight: 2,
          fillColor: "#54a8ff",
          fillOpacity: 1
        }
      ).addTo(map).bindPopup("Sua localização");

      loadArea(center.lat, center.lon, 9);
    },
    e => setStatus(
      e.code === 1
        ? "Permissão de localização negada. Pesquise uma cidade manualmente."
        : "Não foi possível obter sua localização."
    ),
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 60000
    }
  );
}

async function searchLocation() {
  const q = $("#locationInput").value.trim();

  if (!q) {
    return setStatus("Digite uma cidade, país ou aeroporto.");
  }

  setStatus("Localizando região…");

  try {
    const d = await api(`/api/geocode?q=${encodeURIComponent(q)}`);

    if (!d.results.length) {
      return setStatus("Localização não encontrada.");
    }

    const r = d.results[0];

    $("#locationInput").value =
      r.name.split(",").slice(0, 3).join(",");

    await loadArea(r.lat, r.lon, 8);

  } catch (e) {
    setStatus(e.message);
  }
}

function normalizeAircraftType(value) {
  const q = value.trim().toUpperCase()
    .replace(/[‐‑–—]/g, "-")
    .replace(/\s+/g, " ");

  const aliases = [
    [/^(AIRBUS\s*)?A380(?:-800)?$/, "A388"],
    [/^(AIRBUS\s*)?A320(?:-200)?$/, "A320"],
    [/^(AIRBUS\s*)?A320\s*NEO$/, "A20N"],
    [/^(AIRBUS\s*)?A321\s*NEO$/, "A21N"],
    [/^(AIRBUS\s*)?A321(?:-200)?$/, "A321"],
    [/^(AIRBUS\s*)?A330(?:-300)?$/, "A333"],
    [/^(AIRBUS\s*)?A330\s*NEO$/, "A339"],
    [/^(AIRBUS\s*)?A350(?:-900)?$/, "A359"],
    [/^(AIRBUS\s*)?A350-1000$/, "A35K"],
    [/^(BOEING\s*)?737-800$/, "B738"],
    [/^(BOEING\s*)?737\s*MAX\s*8$/, "B38M"],
    [/^(BOEING\s*)?737\s*MAX\s*9$/, "B39M"],
    [/^(BOEING\s*)?737-700$/, "B737"],
    [/^(BOEING\s*)?747-400$/, "B744"],
    [/^(BOEING\s*)?747-8$/, "B748"],
    [/^(BOEING\s*)?767-300$/, "B763"],
    [/^(BOEING\s*)?777-200$/, "B772"],
    [/^(BOEING\s*)?777-300ER$/, "B77W"],
    [/^(BOEING\s*)?787-8$/, "B788"],
    [/^(BOEING\s*)?787-9$/, "B789"],
    [/^(BOEING\s*)?787-10$/, "B78X"],
    [/^(EMBRAER\s*)?E190$/, "E190"],
    [/^(EMBRAER\s*)?E195-E2?$/, "E195"],
    [/^(ATR\s*)?72-600$/, "AT76"],
    [/^(ATR\s*)?72$/, "AT76"]
  ];

  for (const [pattern, code] of aliases) {
    if (pattern.test(q)) return code;
  }

  return q.replace(/[^A-Z0-9]/g, "");
}

function normalizeAirlineCallsign(value) {
  const q = value.trim().toUpperCase();

  const airlines = {
    "GOL":"GLO",
    "GOL LINHAS AEREAS":"GLO",
    "GOL LINHAS AÉREAS":"GLO",
    "LATAM":"LAN",
    "LATAM AIRLINES":"LAN",
    "AZUL":"AZU",
    "AZUL LINHAS AEREAS":"AZU",
    "EMIRATES":"UAE",
    "QATAR":"QTR",
    "QATAR AIRWAYS":"QTR",
    "LUFTHANSA":"DLH",
    "AMERICAN":"AAL",
    "AMERICAN AIRLINES":"AAL",
    "UNITED":"UAL",
    "UNITED AIRLINES":"UAL",
    "DELTA":"DAL",
    "DELTA AIR LINES":"DAL",
    "BRITISH AIRWAYS":"BAW",
    "AIR FRANCE":"AFR",
    "KLM":"KLM",
    "TURKISH AIRLINES":"THY",
    "RYANAIR":"RYR",
    "EASYJET":"EZY",
    "SINGAPORE AIRLINES":"SIA",
    "QANTAS":"QFA",
    "AIR CANADA":"ACA",
    "AVIANCA":"AVA",
    "COPA":"CMP",
    "COPA AIRLINES":"CMP",
    "AEROMEXICO":"AMX",
    "IBERIA":"IBE",
    "TAP":"TAP",
    "TAP AIR PORTUGAL":"TAP",
    "ETIHAD":"ETD",
    "SAUDIA":"SVA",
    "AIR INDIA":"AIC",
    "INDIGO":"IGO",
    "JAPAN AIRLINES":"JAL",
    "ANA":"ANA",
    "KOREAN AIR":"KAL",
    "AIR CHINA":"CCA"
  };

  return airlines[q] || q.replace(/[^A-Z0-9]/g, "");
}

async function searchType() {
  const raw = $("#typeInput").value.trim();

  if (!raw) {
    return setStatus("Digite um modelo, por exemplo Airbus A380 ou Boeing 737-800.");
  }

  const q = normalizeAircraftType(raw);

  if (!q) return setStatus("Modelo de aeronave inválido.");

  setStatus(`Buscando ${raw} (${q})…`);

  try {
    const d = await api(`/api/type?type=${encodeURIComponent(q)}`);

    clearMarkers();
    aircraft = d.aircraft || [];

    renderMap();
    renderList();

    if (aircraft[0]) {
      center = {
        lat: aircraft[0].lat,
        lon: aircraft[0].lon
      };

      map.setView([center.lat, center.lon], 5);
    }

    $("#lastUpdate").textContent = "Busca por modelo";

    setStatus(
      `${aircraft.length} aeronave(s) do modelo ${raw} encontradas na cobertura da fonte.`
    );

  } catch (e) {
    setStatus(e.message || "Não foi possível buscar esse modelo.");
  }
}

async function searchFlight() {
  const raw = $("#flightInput").value.trim();

  if (!raw) {
    return setStatus("Digite um callsign ou companhia aérea, por exemplo UAE123 ou GOL.");
  }

  const q = normalizeAirlineCallsign(raw);

  setStatus(`Buscando ${raw}…`);

  try {
    const d = await api(`/api/callsign?q=${encodeURIComponent(q)}`);

    clearMarkers();
    aircraft = d.aircraft || [];

    renderMap();
    renderList();

    if (aircraft[0]) {
      center = {
        lat: aircraft[0].lat,
        lon: aircraft[0].lon
      };

      map.setView([center.lat, center.lon], 7);
    }

    $("#lastUpdate").textContent = "Busca por voo/companhia";

    setStatus(`${aircraft.length} resultado(s) para ${raw}.`);

  } catch (e) {
    setStatus(
      "Voo ou companhia não encontrado(a), ou nenhuma aeronave está sendo recebida neste momento."
    );
  }
}

function airportText(x) {
  if (!x) return "Não informado";

  return [
    x.municipality,
    x.iata_code ? `(${x.iata_code})` : null,
    x.name
  ].filter(Boolean).join(" · ") || "Não informado";
}

function etaText(a, dest) {
  const lat = Number(dest?.latitude);
  const lon = Number(dest?.longitude);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    !Number.isFinite(a.speed) ||
    a.speed < 30
  ) {
    return "Não disponível";
  }

  const km = haversine(a.lat, a.lon, lat, lon);
  const speed = a.speed * 1.852;

  if (!Number.isFinite(km) || km < 0) return "Não disponível";

  const mins = Math.round(km / speed * 60);

  if (mins > 900) return "Não confiável";

  const arrival = new Date(Date.now() + mins * 60000);

  return `${
    mins < 60
      ? `${mins} min`
      : `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")} min`
  } · ${arrival.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit"
  })}`;
}

async function getRoute(a) {
  if (!a.callsign) return null;

  if (routeCache.has(a.callsign)) {
    return routeCache.get(a.callsign);
  }

  try {
    const d = await api(
      `/api/route?callsign=${encodeURIComponent(a.callsign)}`
    );

    routeCache.set(a.callsign, d.route || null);

    return d.route || null;

  } catch {
    return null;
  }
}

function routeCoordinates(route) {
  const origin = route?.origin;
  const destination = route?.destination;

  if (!origin || !destination) return null;

  const originLat = Number(origin.latitude);
  const originLon = Number(origin.longitude);
  const destLat = Number(destination.latitude);
  const destLon = Number(destination.longitude);

  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLon) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLon)
  ) {
    return null;
  }

  if (
    Math.abs(originLat) > 90 ||
    Math.abs(destLat) > 90 ||
    Math.abs(originLon) > 180 ||
    Math.abs(destLon) > 180
  ) {
    return null;
  }

  return {
    origin: [originLat, originLon],
    destination: [destLat, destLon]
  };
}

function routeColor(a) {
  const palette = [
    "#42d8d0",
    "#ffbd59",
    "#8b9dff",
    "#ff8b8b",
    "#c18cff",
    "#70d890",
    "#ffa65e"
  ];

  const name = airlineGuess(a);
  let hash = 0;

  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }

  return palette[Math.abs(hash) % palette.length];
}

function drawFlightRoute(a, route) {
  clearFlightRoute();

  const coords = routeCoordinates(route);

  if (!coords) {
    return false;
  }

  const color = routeColor(a);

  const line = L.polyline(
    [coords.origin, coords.destination],
    {
      color,
      weight: 4,
      opacity: 0.85,
      dashArray: "10 8",
      lineCap: "round"
    }
  );

  const originMarker = L.circleMarker(coords.origin, {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: "#29c77a",
    fillOpacity: 1
  }).bindPopup(
    `<b>Origem</b><br>${esc(airportText(route.origin))}`
  );

  const destinationMarker = L.circleMarker(coords.destination, {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: "#ff785f",
    fillOpacity: 1
  }).bindPopup(
    `<b>Destino</b><br>${esc(airportText(route.destination))}`
  );

  const flightMarker = L.circleMarker(
    [a.lat, a.lon],
    {
      radius: 6,
      color: "#ffffff",
      weight: 2,
      fillColor: color,
      fillOpacity: 1
    }
  ).bindPopup(
    `<b>${esc(airlineGuess(a))}</b><br>${esc(a.callsign || "Voo")}`
  );

  routeLayer = L.featureGroup([
    line,
    originMarker,
    destinationMarker,
    flightMarker
  ]).addTo(map);

  return true;
}

function aircraftModelName(code) {
  const models = {
    A318:"Airbus A318",
    A319:"Airbus A319",
    A320:"Airbus A320",
    A321:"Airbus A321",
    A20N:"Airbus A320neo",
    A21N:"Airbus A321neo",
    A332:"Airbus A330-200",
    A333:"Airbus A330-300",
    A339:"Airbus A330neo",
    A359:"Airbus A350-900",
    A35K:"Airbus A350-1000",
    A388:"Airbus A380",
    B737:"Boeing 737",
    B738:"Boeing 737-800",
    B739:"Boeing 737-900",
    B38M:"Boeing 737 MAX 8",
    B772:"Boeing 777-200",
    B77W:"Boeing 777-300ER",
    B788:"Boeing 787-8",
    B789:"Boeing 787-9",
    B78X:"Boeing 787-10",
    E190:"Embraer 190",
    E195:"Embraer 195",
    E295:"Embraer E195-E2",
    E75L:"Embraer E175",
    CRJ9:"Bombardier CRJ-900",
    AT76:"ATR 72-600"
  };

  return models[String(code || "").toUpperCase()] ||
    String(code || "commercial passenger aircraft");
}

async function getPhoto(a, company) {
  const key = a.hex || a.registration ||
    `${a.type || ""}|${company || ""}`;

  if (photoCache.has(key)) {
    return photoCache.get(key);
  }

  const promise = (async () => {
    try {
      const p = new URLSearchParams();

      if (a.hex) p.set("hex", a.hex);
      if (a.registration) p.set("reg", a.registration);

      p.set("model", aircraftModelName(a.type));

      if (company && company !== "Companhia não identificada") {
        p.set("airline", company);
      }

      return await api(`/api/photo?${p.toString()}`);

    } catch {
      return null;
    }
  })();

  photoCache.set(key, promise);

  return promise;
}

function hydratePhotoImages(root) {
  root.querySelectorAll("[data-photo-hex]").forEach(async img => {
    const a = aircraft.find(x => x.hex === img.dataset.photoHex);

    if (!a) return;

    const photo = await getPhoto(a, airlineGuess(a));

    if (!photo?.url || !img.isConnected) return;

    img.onload = () => {
      img.classList.add("loaded");

      const fallback = img.parentElement.querySelector(
        ".plane-thumb-fallback,.ar-photo-fallback"
      );

      if (fallback) fallback.classList.add("hidden");
    };

    img.onerror = () => img.removeAttribute("src");

    img.src = photo.url;
  });
}

function initialsLogo(company) {
  return `<span class="airline-logo-fallback">${esc(airlineInitials(company))}</span>`;
}

async function showDetails(a) {
  selected = a;

  const company = airlineGuess(a);

  $("#detailModal").classList.remove("hidden");

  $("#detailModal").style.zIndex =
    $("#arOverlay").classList.contains("hidden") ? "2000" : "4000";

  $("#detailContent").innerHTML = `
    <div class="detail-photo-wrap">
      <div class="photo-placeholder">✈<small>Foto da aeronave</small></div>
      <img class="detail-photo hidden" id="detailPhoto"
        alt="Foto da aeronave" loading="lazy">
    </div>

    <small class="photo-credit hidden" id="photoCredit"></small>

    <div class="detail-airline">
      ${initialsLogo(company)}
      <div>
        <div class="detail-title">${esc(company)}</div>
        <div class="detail-sub">
          ${esc(a.callsign || "Voo sem callsign")}
          · ${esc(a.type || "Modelo não identificado")}
          · ${esc(a.registration || "Matrícula não informada")}
        </div>
      </div>
    </div>

    <div class="detail-grid">
      <div class="detail-cell">
        <small>Origem</small>
        <b id="originValue">Consultando rota…</b>
      </div>

      <div class="detail-cell">
        <small>Destino</small>
        <b id="destValue">Consultando rota…</b>
      </div>

      <div class="detail-cell">
        <small>Chegada estimada</small>
        <b id="etaValue">Calculando…</b>
      </div>

      <div class="detail-cell">
        <small>Velocidade em relação ao solo</small>
        <b>${kmh(a)}</b>
      </div>

      <div class="detail-cell">
        <small>Fase estimada</small>
        <b>${flightPhase(a).label}</b>
      </div>

      <div class="detail-cell">
        <small>Altitude</small>
        <b>${fmtAlt(a)}</b>
      </div>

      <div class="detail-cell">
        <small>Direção</small>
        <b>${a.track == null ? "Não disponível" : `${Math.round(a.track)}°`}</b>
      </div>

      <div class="detail-cell">
        <small>Matrícula</small>
        <b>${esc(a.registration || "Não disponível")}</b>
      </div>

      <div class="detail-cell">
        <small>Código ICAO</small>
        <b>${esc(a.hex || "Não disponível")}</b>
      </div>

      <div class="detail-cell">
        <small>Último sinal</small>
        <b>${a.seen == null ? "—" : `${a.seen.toFixed(1)} s atrás`}</b>
      </div>

      <div class="detail-cell">
        <small>Tipo de aeronave</small>
        <b>${esc(a.type || "Não identificado")}</b>
      </div>
    </div>

    <p class="hint" id="routeNote">
      Informações de rota e previsão são estimativas, não dados operacionais oficiais.
    </p>`;

  const current = a;

  const [photo, route] = await Promise.all([
    getPhoto(a, company),
    getRoute(a)
  ]);

  if (selected?.hex !== current.hex) return;

  if (photo?.url) {
    const img = $("#detailPhoto");

    img.onload = () => {
      img.classList.remove("hidden");
      $(".photo-placeholder").classList.add("hidden");
    };

    img.onerror = () => img.classList.add("hidden");

    img.src = photo.url;

    const credit = $("#photoCredit");

    if (credit) {
      if (photo.exact) {
        credit.innerHTML =
          `Foto real desta aeronave` +
          `${photo.photographer ? ` · © ${esc(photo.photographer)}` : ""}` +
          `${photo.link
            ? ` · <a href="${esc(photo.link)}" target="_blank" rel="noopener">Planespotters.net</a>`
            : " · Planespotters.net"}`;
      } else {
        credit.textContent =
          "Foto ilustrativa do modelo (não há foto desta matrícula exata) · Wikimedia Commons";
      }

      credit.classList.remove("hidden");
    }
  }

  if (route) {
    const airline =
      route.airline?.name ||
      route.airline?.name_english ||
      company;

    const logoName = route.airline?.name
      ? String(route.airline.name)
      : airline;

    $(".detail-title").textContent = logoName;

    $("#originValue").textContent = airportText(route.origin);
    $("#destValue").textContent = airportText(route.destination);
    $("#etaValue").textContent = etaText(a, route.destination);

    const drawn = drawFlightRoute(a, route);

    if (!drawn) {
      $("#routeNote").textContent =
        "A fonte informou os aeroportos, mas não forneceu coordenadas válidas para desenhar a rota no mapa.";
    }

  } else {
    $("#originValue").textContent = "Não identificado";
    $("#destValue").textContent = "Não identificado";
    $("#etaValue").textContent = "Sem dados suficientes";

    $("#routeNote").textContent =
      "A fonte não forneceu rota para este callsign. Isso é comum em voos privados, regionais ou sem plano de voo público.";
  }
}

function closeDetail() {
  $("#detailModal").classList.add("hidden");
  clearFlightRoute();
  selected = null;
}

function bearing(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;

  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);

  const x =
    Math.cos(lat1 * r) * Math.sin(lat2 * r) -
    Math.sin(lat1 * r) * Math.cos(lat2 * r) *
    Math.cos((lon2 - lon1) * r);

  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function angleDiff(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

async function startAR() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("Câmera não suportada. Use HTTPS e um navegador compatível.");
    return;
  }

  if (!userLocation) {
    const ok = await new Promise(resolve => {
      navigator.geolocation?.getCurrentPosition(
        p => {
          userLocation = {
            lat: p.coords.latitude,
            lon: p.coords.longitude
          };

          center = userLocation;
          resolve(true);
        },
        () => resolve(false),
        {
          enableHighAccuracy: true,
          timeout: 12000
        }
      );
    });

    if (!ok) {
      setStatus("Para alinhar aeronaves com a câmera, permita a localização.");
      return;
    }
  }

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    $("#camera").srcObject = cameraStream;
    $("#arOverlay").classList.remove("hidden");

    await loadArea(userLocation.lat, userLocation.lon, 9);

    $("#arStatus").textContent = "Câmera ativa · alinhe a direção";

    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      const p = await DeviceOrientationEvent.requestPermission();

      if (p !== "granted") {
        throw new Error("Permissão dos sensores negada.");
      }
    }

    heading = null;
    pitch = null;

    orientationHandler = e => {
      heading = Number.isFinite(e.webkitCompassHeading)
        ? e.webkitCompassHeading
        : Number.isFinite(e.alpha)
          ? (360 - e.alpha) % 360
          : null;

      pitch = devicePitchFromOrientation(e);
    };

    window.addEventListener(
      "deviceorientation",
      orientationHandler,
      true
    );

    arTimer = setInterval(updateAR, 1500);

  } catch (e) {
    stopAR();

    setStatus(
      `Não foi possível iniciar AR: ${e.message || "permissão negada"}`
    );
  }
}

function updateAR() {
  if (!userLocation || heading === null) {
    $("#arStatus").textContent = "Aguardando bússola do aparelho…";
    return;
  }

  if (pitch === null) {
    $("#arStatus").textContent = "Aguardando sensor de inclinação…";
    return;
  }

  const matches = aircraft.filter(a => {
    const b = bearing(
      userLocation.lat,
      userLocation.lon,
      a.lat,
      a.lon
    );

    if (angleDiff(b, heading) >= 12) return false;
    if (distKm(a) >= 180) return false;

    const elev = elevationDeg(a);

    if (elev === null) return false;
    if (angleDiff(elev, pitch) >= 14) return false;

    return true;

  }).sort((a, b) => distKm(a) - distKm(b)).slice(0, 1);

  const cards = $("#arCards");

  cards.innerHTML = matches.length
    ? matches.map(a => {
        const company = airlineGuess(a);

        return `
          <button type="button" class="ar-aircraft-card"
            data-ar-hex="${esc(a.hex)}">

            <span class="ar-card-photo">
              <span class="ar-photo-fallback">✈</span>
              <img data-photo-hex="${esc(a.hex)}"
                alt="Foto da aeronave" loading="lazy">
            </span>

            <span class="ar-card-copy">
              <b>${esc(company)}</b>

              <small>
                ${esc(a.callsign || a.registration || "Voo sem identificação")}
                · ${esc(a.type || "Modelo não identificado")}
              </small>

              <small>
                ${kmh(a)} · ${fmtAlt(a)} · ${Math.round(distKm(a))} km
              </small>

              <small>${flightPhase(a).label}</small>
            </span>

            <span class="ar-card-chevron">›</span>
          </button>`;
      }).join("")
    : '<div class="ar-empty">Nenhuma aeronave alinhada com a câmera agora.</div>';

  cards.querySelectorAll("[data-ar-hex]").forEach(el => {
    el.addEventListener("click", () => {
      const a = aircraft.find(x => x.hex === el.dataset.arHex);
      if (a) showDetails(a);
    });
  });

  hydratePhotoImages(cards);

  $("#arStatus").textContent =
    `Bússola: ${Math.round(heading)}° · Inclinação: ${Math.round(pitch)}° · ${matches.length} aeronave(s) alinhada(s)`;
}

function stopAR() {
  if (arTimer) clearInterval(arTimer);

  arTimer = null;

  if (orientationHandler) {
    window.removeEventListener(
      "deviceorientation",
      orientationHandler,
      true
    );
  }

  orientationHandler = null;

  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
  }

  cameraStream = null;

  $("#arOverlay").classList.add("hidden");
  $("#detailModal").style.zIndex = "2000";
}

// Eventos
$("#nearbyBtn").onclick = locate;
$("#searchLocation").onclick = searchLocation;
$("#typeSearchBtn").onclick = searchType;
$("#flightSearchBtn").onclick = searchFlight;

$("#mapRefresh").onclick = () =>
  loadArea(center.lat, center.lon, Math.max(map.getZoom(), 5));

$("#sortBtn").onclick = () => {
  setStatus(
    "A lista está ordenada pelas aeronaves mais próximas do centro do mapa."
  );
};

$("#fullscreenBtn").onclick = () => {
  $("#map").requestFullscreen?.();
  setTimeout(() => map.invalidateSize(), 300);
};

$("#startAr").onclick = startAR;
$("#closeAr").onclick = stopAR;

$("#arMapBtn").onclick = () => {
  stopAR();
  $("#map").scrollIntoView({ behavior: "smooth" });
  map.setView([center.lat, center.lon], 9);
};

$("#closeDetail").onclick = closeDetail;
$("#modalBackdrop").onclick = closeDetail;

$("#settingsBtn").onclick = () =>
  $("#passwordModal").classList.remove("hidden");

$("#closeSettings").onclick = () =>
  $("#passwordModal").classList.add("hidden");

$("#passwordBackdrop").onclick = () =>
  $("#passwordModal").classList.add("hidden");

$("#savePassword").onclick = () => {
  password = $("#sitePassword").value;

  sessionStorage.setItem("skyradar_password", password);

  $("#passwordModal").classList.add("hidden");

  loadArea(center.lat, center.lon);
};

$("#locationInput").addEventListener("keydown", e => {
  if (e.key === "Enter") searchLocation();
});

$("#typeInput").addEventListener("keydown", e => {
  if (e.key === "Enter") searchType();
});

$("#flightInput").addEventListener("keydown", e => {
  if (e.key === "Enter") searchFlight();
});

window.addEventListener("beforeunload", stopAR);

// Inicialização
initMap();

loadArea().then(() => {
  setInterval(() => {
    if (
      $("#arOverlay").classList.contains("hidden") &&
      !document.hidden
    ) {
      loadArea(center.lat, center.lon, map.getZoom(), false);
    }
  }, POLL_INTERVAL);
});
