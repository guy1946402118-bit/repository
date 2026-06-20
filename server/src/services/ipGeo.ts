/**
 * IP 地理位置解析服务
 * 使用 ip-api.com 免费接口（无需 API Key，限 45 次/分钟）
 * 返回：country, city, region, lat, lng, timezone 等
 */

interface GeoInfo {
  country: string;
  countryCode: string;
  city: string;
  region: string;
  regionName: string;
  lat: number;
  lon: number;
  timezone: string;
  isp: string;
  org: string;
  as: string;
}

// 内存缓存：IP → GeoInfo（TTL 24h）
const cache = new Map<string, { data: GeoInfo; ts: number }>();
const CACHE_TTL = 24 * 60 * 60 * 1000;

// 已知 IP 的地理位置映射（用于本地开发/测试）
const KNOWN_LOCATIONS: Record<string, Partial<GeoInfo>> = {
  '127.0.0.1': { country: '中国', countryCode: 'CN', city: '北京', region: '北京', lat: 39.9042, lon: 116.4074 },
  '::1':        { country: '中国', countryCode: 'CN', city: '北京', region: '北京', lat: 39.9042, lon: 116.4074 },
  'localhost':  { country: '中国', countryCode: 'CN', city: '北京', region: '北京', lat: 39.9042, lon: 116.4074 },
  '::ffff:127.0.0.1': { country: '中国', countryCode: 'CN', city: '北京', region: '北京', lat: 39.9042, lon: 116.4074 },
  'unknown':    { country: '未知', countryCode: '--', city: '', region: '', lat: 0, lon: 0 },
};

// 主要国家/地区的默认坐标（当 IP 无法定位时使用）
const COUNTRY_DEFAULT_COORDS: Record<string, { lat: number; lon: number }> = {
  '中国':     { lat: 35.86,  lon: 104.19 },
  'United States': { lat: 37.09,  lon: -95.71 },
  '日本':     { lat: 36.20,  lon: 138.25 },
  '韩国':     { lat: 35.91,  lon: 127.77 },
  '英国':     { lat: 55.38,  lon: -3.44 },
  '德国':     { lat: 51.17,  lon: 10.45 },
  '法国':     { lat: 46.23,  lon: 2.21 },
  '俄罗斯':   { lat: 61.52,  lon: 105.32 },
  '巴西':     { lat: -14.24, lon: -51.93 },
  '澳大利亚': { lat: -25.27,  lon: 133.78 },
  '印度':     { lat: 20.59,  lon: 78.96 },
  '新加坡':   { lat: 1.35,    lon: 103.82 },
  '加拿大':   { lat: 56.13,  lon: -106.35 },
};

export async function resolveIP(ip: string): Promise<GeoInfo | null> {
  // 1. 检查缓存
  const cached = cache.get(ip);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.data;
  }

  // 2. 检查已知 IP（localhost 等）
  if (KNOWN_LOCATIONS[ip]) {
    const result = { ...KNOWN_LOCATIONS[ip] } as GeoInfo;
    // 填充默认值
    result.countryCode ??= '--';
    result.regionName ??= result.region ?? '';
    result.timezone ??= 'Asia/Shanghai';
    result.isp ??= 'Local Network';
    result.org ??= 'Local';
    result.as ??= 'AS0 Local';
    if (!result.lon) result.lon = 116.4074;
    if (!result.lat) result.lat = 39.9042;

    cache.set(ip, { data: result, ts: Date.now() });
    return result;
  }

  try {
    // 3. 调用 ip-api.com 免费 API
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(`http://ip-api.com/json/${ip}?fields=status,country,countryCode,region,regionName,city,lat,lon,timezone,isp,org,as`, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json' },
    });

    clearTimeout(timeout);

    if (!res.ok) {
      console.warn(`[IPGeo] API 返回错误: ${res.status} for IP ${ip}`);
      return null;
    }

    const data = await res.json() as Record<string, unknown>;

    if (data.status !== 'success') {
      console.warn(`[IPGeo] 解析失败: ${data.message} for IP ${ip}`);
      return null;
    }

    const geoInfo: GeoInfo = {
      country: String(data.country || ''),
      countryCode: String(data.countryCode || ''),
      region: String(data.region || ''),
      regionName: String(data.regionName || ''),
      city: String(data.city || ''),
      lat: Number(data.lat) || 0,
      lon: Number(data.lon) || 0,
      timezone: String(data.timezone || ''),
      isp: String(data.isp || ''),
      org: String(data.org || ''),
      as: String(data.as || ''),
    };

    // 写入缓存
    cache.set(ip, { data: geoInfo, ts: Date.now() });

    console.log(`[IPGeo] ✅ ${ip} → ${geoInfo.country} / ${geoInfo.city} (${geoInfo.lat.toFixed(2)}, ${geoInfo.lon.toFixed(2)})`);
    return geoInfo;
  } catch (err) {
    console.warn(`[IPGeo] ⚠️ 解析异常 IP=${ip}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

/** 获取国家的默认坐标（用于无法精确定位时） */
export function getCountryCoords(country: string): { lat: number; lon: number } {
  // 先精确匹配中文/英文名
  if (COUNTRY_DEFAULT_COORDS[country]) return COUNTRY_DEFAULT_COORDS[country];
  // 模糊匹配
  for (const [key, coords] of Object.entries(COUNTRY_DEFAULT_COORDS)) {
    if (country.includes(key) || key.includes(country)) return coords;
  }
  // 默认返回中国坐标
  return { lat: 35.86, lon: 104.19 };
}
