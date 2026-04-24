// === State ===
const state = {
  units: { temp: 'celsius', wind: 'kmh', precip: 'mm' },
  location: null, // { name, country, latitude, longitude }
  data: null,
  selectedDayIndex: 0,
};

const ICON_BASE = './assets/images/';

// WMO weather code -> { icon, label }
function codeToWeather(code) {
  if (code === 0) return { icon: 'icon-sunny.webp', label: 'Sunny' };
  if (code === 1 || code === 2) return { icon: 'icon-partly-cloudy.webp', label: 'Partly Cloudy' };
  if (code === 3) return { icon: 'icon-overcast.webp', label: 'Overcast' };
  if (code === 45 || code === 48) return { icon: 'icon-fog.webp', label: 'Fog' };
  if ([51, 53, 55, 56, 57].includes(code)) return { icon: 'icon-drizzle.webp', label: 'Drizzle' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { icon: 'icon-rain.webp', label: 'Rain' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { icon: 'icon-snow.webp', label: 'Snow' };
  if ([95, 96, 99].includes(code)) return { icon: 'icon-storm.webp', label: 'Thunderstorm' };
  return { icon: 'icon-overcast.webp', label: 'Cloudy' };
}

// === Elements ===
const $content = document.getElementById('content');
const $form = document.getElementById('searchForm');
const $input = document.getElementById('searchInput');
const $suggestions = document.getElementById('suggestions');
const $unitsBtn = document.getElementById('unitsBtn');
const $unitsMenu = document.getElementById('unitsMenu');
const $toggleSystem = document.getElementById('toggleSystem');

// === Units menu ===
function refreshUnitOptions() {
  document.querySelectorAll('.unit-option').forEach(btn => {
    const g = btn.dataset.group, v = btn.dataset.value;
    btn.classList.toggle('active', state.units[g] === v);
  });
  const isImperial = state.units.temp === 'fahrenheit'
    && state.units.wind === 'mph'
    && state.units.precip === 'in';
  $toggleSystem.textContent = isImperial ? 'Switch to Metric' : 'Switch to Imperial';
  $toggleSystem.dataset.system = isImperial ? 'imperial' : 'metric';
}
$unitsBtn.addEventListener('click', () => {
  const open = !$unitsMenu.hidden;
  $unitsMenu.hidden = open;
  $unitsBtn.setAttribute('aria-expanded', String(!open));
});
document.addEventListener('click', e => {
  if (!e.target.closest('.units-wrapper')) $unitsMenu.hidden = true;
});
$toggleSystem.addEventListener('click', () => {
  if ($toggleSystem.dataset.system === 'imperial') {
    state.units = { temp: 'celsius', wind: 'kmh', precip: 'mm' };
  } else {
    state.units = { temp: 'fahrenheit', wind: 'mph', precip: 'in' };
  }
  refreshUnitOptions();
  if (state.location) loadWeather();
});
document.querySelectorAll('.unit-option').forEach(btn => {
  btn.addEventListener('click', () => {
    state.units[btn.dataset.group] = btn.dataset.value;
    refreshUnitOptions();
    if (state.location) loadWeather();
  });
});
refreshUnitOptions();

// === Search / autocomplete ===
let searchTimer;
$input.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = $input.value.trim();
  if (q.length < 2) { $suggestions.hidden = true; return; }
  searchTimer = setTimeout(() => fetchSuggestions(q), 250);
});
document.addEventListener('click', e => {
  if (!e.target.closest('.search-input-wrap')) $suggestions.hidden = true;
});

async function fetchSuggestions(q) {
  $suggestions.hidden = false;
  $suggestions.innerHTML = '<div class="suggestion loading">Searching...</div>';
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`);
    const j = await r.json();
    const results = j.results || [];
    if (!results.length) {
      $suggestions.innerHTML = '<div class="suggestion empty">No results found</div>';
      return;
    }
    $suggestions.innerHTML = results.map((r, i) => {
      const sub = [r.admin1, r.country].filter(Boolean).join(', ');
      return `<div class="suggestion" data-i="${i}">${r.name}${sub ? ', ' + sub : ''}</div>`;
    }).join('');
    $suggestions.querySelectorAll('.suggestion').forEach(el => {
      el.addEventListener('click', () => {
        const r = results[+el.dataset.i];
        state.location = { name: r.name, country: r.country, latitude: r.latitude, longitude: r.longitude };
        $input.value = `${r.name}, ${r.country || ''}`.replace(/,\s*$/, '');
        $suggestions.hidden = true;
        loadWeather();
      });
    });
  } catch {
    $suggestions.innerHTML = '<div class="suggestion empty">Search failed</div>';
  }
}

$form.addEventListener('submit', async e => {
  e.preventDefault();
  const q = $input.value.trim();
  if (!q) return;
  $suggestions.hidden = true;
  renderLoading();
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`);
    const j = await r.json();
    if (!j.results || !j.results.length) { renderError('No matching location'); return; }
    const r0 = j.results[0];
    state.location = { name: r0.name, country: r0.country, latitude: r0.latitude, longitude: r0.longitude };
    loadWeather();
  } catch {
    renderError();
  }
});

// === Weather fetching ===
async function loadWeather() {
  if (!state.location) return;
  renderLoading();
  const { latitude, longitude } = state.location;
  const params = new URLSearchParams({
    latitude, longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation',
    hourly: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    temperature_unit: state.units.temp,
    wind_speed_unit: state.units.wind,
    precipitation_unit: state.units.precip,
    forecast_days: '7',
  });
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    const j = await r.json();
    state.data = j;
    state.selectedDayIndex = 0;
    render();
  } catch {
    renderError();
  }
}

// === Rendering ===
function renderLoading() {
  $content.innerHTML = `
    <div class="state-card loading">
      <img src="${ICON_BASE}icon-loading.svg" alt="" />
      <h2>Loading...</h2>
      <p>Fetching weather data</p>
    </div>`;
}
function renderError(msg = 'Something went wrong') {
  $content.innerHTML = `
    <div class="state-card">
      <img src="${ICON_BASE}icon-error.svg" alt="" />
      <h2>${msg}</h2>
      <p>We couldn't connect to the server. Please try again.</p>
      <button class="retry-btn" onclick="location.reload()">
        <img src="${ICON_BASE}icon-retry.svg" alt="" /> Retry
      </button>
    </div>`;
}

function tempUnit() { return state.units.temp === 'celsius' ? '°C' : '°F'; }
function windUnit() { return state.units.wind === 'kmh' ? 'km/h' : 'mph'; }
function precipUnit() { return state.units.precip === 'mm' ? 'mm' : 'in'; }
function fmt(n, d = 0) { return n == null ? '—' : Number(n).toFixed(d); }

function dayName(dateStr, opts = { weekday: 'short' }) {
  return new Date(dateStr).toLocaleDateString('en-US', opts);
}
function hourLabel(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', hour12: true });
}

function render() {
  const d = state.data;
  const cur = d.current;
  const w = codeToWeather(cur.weather_code);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
  const loc = `${state.location.name}${state.location.country ? ', ' + state.location.country : ''}`;

  // Daily items
  const daily = d.daily.time.map((t, i) => {
    const dw = codeToWeather(d.daily.weather_code[i]);
    return `
      <div class="daily-item">
        <div class="day">${dayName(t)}</div>
        <img src="${ICON_BASE}${dw.icon}" alt="${dw.label}" />
        <div class="temps">
          <span class="max">${fmt(d.daily.temperature_2m_max[i])}°</span>
          <span class="min">${fmt(d.daily.temperature_2m_min[i])}°</span>
        </div>
      </div>`;
  }).join('');

  // Hourly: filter by selected day
  const selectedDate = d.daily.time[state.selectedDayIndex];
  const hourlyHtml = d.hourly.time.map((t, i) => {
    if (!t.startsWith(selectedDate)) return '';
    const hw = codeToWeather(d.hourly.weather_code[i]);
    return `
      <div class="hour-item">
        <img src="${ICON_BASE}${hw.icon}" alt="${hw.label}" />
        <span class="hour">${hourLabel(t)}</span>
        <span class="temp">${fmt(d.hourly.temperature_2m[i])}°</span>
      </div>`;
  }).join('');

  const dayOptions = d.daily.time.map((t, i) =>
    `<button class="day-option ${i === state.selectedDayIndex ? 'active' : ''}" data-i="${i}">${dayName(t, { weekday: 'long' })}</button>`
  ).join('');

  $content.innerHTML = `
    <div class="weather-grid">
      <div>
        <div class="today-card">
          <div class="today-info">
            <h2>${loc}</h2>
            <p>${today}</p>
          </div>
          <div class="today-temp">
            <img src="${ICON_BASE}${w.icon}" alt="${w.label}" />
            <span class="temp">${fmt(cur.temperature_2m)}°</span>
          </div>
        </div>

        <div class="metrics">
          <div class="metric">
            <div class="metric-label">Feels Like</div>
            <div class="metric-value">${fmt(cur.apparent_temperature)}${tempUnit()}</div>
          </div>
          <div class="metric">
            <div class="metric-label">Humidity</div>
            <div class="metric-value">${fmt(cur.relative_humidity_2m)}%</div>
          </div>
          <div class="metric">
            <div class="metric-label">Wind</div>
            <div class="metric-value">${fmt(cur.wind_speed_10m, 1)} ${windUnit()}</div>
          </div>
          <div class="metric">
            <div class="metric-label">Precipitation</div>
            <div class="metric-value">${fmt(cur.precipitation, 1)} ${precipUnit()}</div>
          </div>
        </div>

        <div class="daily">
          <h3 class="section-title">Daily forecast</h3>
          <div class="daily-grid">${daily}</div>
        </div>
      </div>

      <aside class="hourly">
        <div class="hourly-header">
          <h3>Hourly forecast</h3>
          <div class="day-select-wrap">
            <button class="day-select-btn" id="daySelectBtn">
              <span>${dayName(selectedDate, { weekday: 'long' })}</span>
              <img src="${ICON_BASE}icon-dropdown.svg" alt="" />
            </button>
            <div class="day-select-menu" id="daySelectMenu" hidden>${dayOptions}</div>
          </div>
        </div>
        <div class="hourly-list">${hourlyHtml}</div>
      </aside>
    </div>`;

  // Day selector wiring
  const $dayBtn = document.getElementById('daySelectBtn');
  const $dayMenu = document.getElementById('daySelectMenu');
  $dayBtn.addEventListener('click', e => {
    e.stopPropagation();
    $dayMenu.hidden = !$dayMenu.hidden;
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.day-select-wrap')) $dayMenu.hidden = true;
  }, { once: true });
  $dayMenu.querySelectorAll('.day-option').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedDayIndex = +btn.dataset.i;
      render();
    });
  });
}

// === Initial state ===
$content.innerHTML = `
  <div class="state-card">
    <h2>Welcome to Weather Now</h2>
    <p>Search for any city to see the current weather and 7-day forecast.</p>
  </div>`;
