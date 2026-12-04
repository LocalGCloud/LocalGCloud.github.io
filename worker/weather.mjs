const PROVIDER = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const HOUR = 3600000;
const inflight = new Map();
const response = body => Response.json(body, { headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

export function forecastTheme(data, latitude, now = Date.now()) {
  return selectTheme(data, latitude, now)?.theme ?? 'off';
}

function forecastPeriod(data, now) {
  const rows = data?.properties?.timeseries;
  if (!Array.isArray(rows)) return null;
  let current, nextStart = Infinity;
  for (const row of rows) {
    const start = Date.parse(row?.time);
    if (!Number.isFinite(start) || start <= (current?.start ?? -Infinity)) continue;
    const hourly = row.data?.next_1_hours?.summary?.symbol_code;
    const symbol = hourly || row.data?.next_6_hours?.summary?.symbol_code;
    if (typeof symbol !== 'string' || !symbol) continue;
    const end = start + (hourly ? HOUR : 6 * HOUR);
    if (start > now) nextStart = Math.min(nextStart, start);
    else if (now < end) current = { start, end, symbol, temperature: row.data?.instant?.details?.air_temperature };
  }
  return current && { ...current, end: Math.min(current.end, nextStart) };
}

function localMonth(now, timeZone) {
  if (timeZone) {
    try { return Number(new Intl.DateTimeFormat('en-US', { timeZone, month: 'numeric' }).format(now)); } catch {}
  }
  return new Date(now).getUTCMonth() + 1;
}

function selectTheme(data, latitude, now, timeZone) {
  const period = forecastPeriod(data, now);
  if (!period) return null;
  const { symbol, temperature, end: expiresAt } = period;
  let theme = 'off';
  if (/snow|sleet/.test(symbol)) theme = 'snow';
  else if (/rain/.test(symbol)) theme = 'rain';
  else if (Number.isFinite(temperature) && temperature <= 0) theme = 'winter';
  else if (/^(clearsky|fair|partlycloudy)_day$/.test(symbol)) theme = 'sun';
  else {
    const month = localMonth(now, timeZone);
    if ((latitude >= 23 && (month === 12 || month <= 2)) || (latitude <= -23 && month >= 6 && month <= 8)) theme = 'winter';
    else if ((latitude >= 23 && month >= 9 && month <= 11) || (latitude <= -23 && month >= 3 && month <= 5)) theme = 'autumn';
  }
  return { theme, expiresAt };
}

export async function handleWeather(request, transport = fetch, cache = globalThis.caches?.default, now = Date.now()) {
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET', 'Cache-Control': 'no-store' } });
  const rawLat = request.cf?.latitude, rawLon = request.cf?.longitude;
  const lat = Number(rawLat), lon = Number(rawLon);
  if (rawLat == null || rawLat === '' || rawLon == null || rawLon === '' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return response({ theme: 'off', expiresAt: now + 1800000, unavailable: true });
  // Share forecasts for a coarse area; never forward the visitor IP or exact coordinates.
  const latitude = Math.round(lat * 4) / 4, longitude = Math.round(lon * 4) / 4;
  const key = new Request(new URL(`/__weather-cache/${latitude}/${longitude}`, request.url));
  let cached;
  try { cached = await (await cache?.match(key))?.json(); } catch {}
  const present = record => {
    const weather = selectTheme(record?.data, latitude, now, request.cf?.timezone);
    return response({
      theme: weather?.theme ?? 'off',
      expiresAt: weather ? Math.min(weather.expiresAt, record.expiresAt) : Math.min(record?.expiresAt ?? Infinity, now + 300000),
      ...(!weather ? { unavailable: true } : {}),
    });
  };
  if (cached?.expiresAt > now) return present(cached);
  const area = `${latitude},${longitude}`;
  if (!inflight.has(area)) inflight.set(area, (async () => {
    let record = cached;
    try {
      const headers = { 'User-Agent': 'LocalCloud/1.0 (https://local.cloud/contact/)', Accept: 'application/json' };
      if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;
      const upstream = await transport(`${PROVIDER}?lat=${latitude}&lon=${longitude}`, { headers, signal: AbortSignal.timeout(4000) });
      if (!upstream.ok && upstream.status !== 304) throw Error('Weather unavailable');
      if (upstream.status === 304 && !cached?.data) throw Error('No cached forecast');
      if (upstream.status === 203) console.warn('Weather provider endpoint is deprecated');
      record = {
        data: upstream.status === 304 ? cached.data : await upstream.json(),
        lastModified: upstream.headers.get('Last-Modified') ?? cached?.lastModified,
        expiresAt: Math.max(now + 1800000, Date.parse(upstream.headers.get('Expires')) || 0),
      };
    } catch {
      record = { data: cached?.data ?? null, lastModified: cached?.lastModified, expiresAt: now + 300000 };
    }
    try { await cache?.put(key, Response.json(record, { headers: { 'Cache-Control': 'public, max-age=86400' } })); } catch {}
    return record;
  })().finally(() => inflight.delete(area)));
  return present(await inflight.get(area));
}
