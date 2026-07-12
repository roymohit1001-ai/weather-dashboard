import React, { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import {
  LineChart, Line,
  BarChart, Bar,
  AreaChart, Area,
  PieChart, Pie, Cell, Sector,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
  ScatterChart, Scatter, ZAxis
} from 'recharts';
import { createPortal } from 'react-dom';

import { Calendar, Droplets, Gauge, Wind, AlertCircle, RefreshCw, TrendingUp, TrendingDown, Activity, Zap, BarChart3, PieChart as PieIcon, LineChart as LineIcon, LogOut, User, ChevronDown, CloudFog, Flame, ShieldCheck, Sun, Moon } from 'lucide-react';

// Standard (CPCB) AQI severity bands — status color + label, never color alone.
// Fixed regardless of theme: status colors are reserved and never re-themed.
const AQI_BANDS = [
  { max: 50, label: 'Good', color: '#0ca30c' },
  { max: 100, label: 'Satisfactory', color: '#84cc16' },
  { max: 200, label: 'Moderate', color: '#fab219' },
  { max: 300, label: 'Poor', color: '#ec835a' },
  { max: 400, label: 'Very Poor', color: '#d03b3b' },
  { max: Infinity, label: 'Severe', color: '#a21caf' },
];

const getAqiStatus = (aqiValue, category) => {
  const band = AQI_BANDS.find(b => aqiValue <= b.max) || AQI_BANDS[AQI_BANDS.length - 1];
  return { label: category || band.label, color: band.color };
};

// Fixed-order categorical palette (identity, never cycled), stepped per theme.
const CATEGORICAL = {
  light: ['#2a78d6', '#1baf7a', '#eda100', '#008300', '#4a3aa7', '#e34948', '#e87ba4', '#eb6834'],
  dark:  ['#3987e5', '#199e70', '#c98500', '#008300', '#9085e9', '#e66767', '#d55181', '#d95926'],
};

// Chart chrome tokens (grid, axis, tooltip) per theme.
const CHART_TOKENS = {
  light: {
    grid: '#e1e0d9',
    axis: '#c3c2b7',
    tick: '#52514e',
    tooltipBg: '#ffffff',
    tooltipBorder: '#e1e0d9',
    tooltipText: '#0b0b0b',
    tooltipMuted: '#52514e',
  },
  dark: {
    grid: '#2c2c2a',
    axis: '#383835',
    tick: '#c3c2b7',
    tooltipBg: '#1a1a19',
    tooltipBorder: '#2c2c2a',
    tooltipText: '#ffffff',
    tooltipMuted: '#c3c2b7',
  },
};

// Picks near-black or near-white label ink by the fill's luminance (WCAG relative luminance).
const getContrastText = (hex) => {
  const c = (hex || '#888888').replace('#', '');
  const r = parseInt(c.substring(0, 2), 16) / 255;
  const g = parseInt(c.substring(2, 4), 16) / 255;
  const b = parseInt(c.substring(4, 6), 16) / 255;
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.45 ? '#0b0b0b' : '#ffffff';
};

const hexToHsl = (hex) => {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16) / 255;
  const g = parseInt(c.substring(2, 4), 16) / 255;
  const b = parseInt(c.substring(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
};

const hslToHex = (h, s, l) => {
  const sNorm = s / 100, lNorm = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n) => lNorm - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
};

// Ordinal encoding (one hue, monotone lightness) for pies with too many slots to
// stay categorical — avoids cycling the fixed 8-hue set past its CVD-safe limit.
const buildSequentialRamp = (baseHex, count, theme) => {
  const [h] = hexToHsl(baseHex);
  const sat = 62;
  const [startL, endL] = theme === 'dark' ? [72, 42] : [82, 38];
  if (count <= 1) return [hslToHex(h, sat, (startL + endL) / 2)];
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    return hslToHex(h, sat, startL + (endL - startL) * t);
  });
};

const ITEMS_PER_PAGE = 50;
// Using the provided Google Sheets URL
//const SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRh0f1P9TTor8cUKK9YqZzvz91_waTAcpADbuQZWz6XZrWOiZe7BdGVwelR3unpYUOi31PrG1deLfit/pub?output=csv';

const SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTTLtvOCIZMhY9EEuPDONeTdOUiihxKytmR1iZo0N-ZsjNQ8BHagI887Jho_oFs45aTE133nWGvZK4r/pub?output=csv';

const App = ({ onLogout }) => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedMetric, setSelectedMetric] = useState('temperature');

  // Theme: persisted, defaults to the OS preference on first visit.
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem('aq_theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('aq_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'));

  const categorical = CATEGORICAL[theme];
  const tokens = CHART_TOKENS[theme];

  // Initialize date range to last 30 days
  const getDefault30DaysRange = () => {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    return {
      start: start.toISOString().slice(0, 16),
      end: end.toISOString().slice(0, 16)
    };
  };

  const [dateRange, setDateRange] = useState(getDefault30DaysRange());

  // Master State for Graph Type Selection - prefer bar charts by default
  const [graphType, setGraphType] = useState('bar');

  // Account menu state (top-right)
  const [accountOpen, setAccountOpen] = useState(false);
  // position for fixed menu so it floats above everything
  const [menuPos, setMenuPos] = useState(null);
  const accountRef = React.useRef(null);
  const accountBtnRef = React.useRef(null);
  const menuRef = React.useRef(null);

  // Close the account menu when clicking outside (handles fixed menu correctly)
  useEffect(() => {
    const onDocClick = (e) => {
      if (!accountOpen) return;
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (accountBtnRef.current && accountBtnRef.current.contains(e.target)) return;
      setAccountOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [accountOpen]);

  // Simple CSV Parser (improved: detects delimiter and normalizes headers to snake_case)
  const parseCSV = (text) => {
    const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
    if (lines.length === 0) return [];

    const headerLine = lines[0];
    const delim = headerLine.includes('\t') ? '\t' : ',';
    const headers = headerLine.split(delim).map(h => h.trim().replace(/^"|"$/g, ''));

    // normalize headers to snake_case keys: e.g. "TIME&DATE" -> "time_date", "CO2_MG811" -> "co2_mg811"
    const normHeaders = headers.map(h => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'));

    return lines.slice(1).map(line => {
      const values = line.split(delim);
      const entry = {};

      normHeaders.forEach((header, index) => {
        const raw = values[index] ? values[index].trim().replace(/^"|"$/g, '') : '';
        entry[header] = raw;
      });
      return entry;
    });
  };

  // Parse DD/MM/YYYY HH:mm:ss or MM/DD/YYYY HH:mm:ss (heuristic)
  const parseDate = (dateStr) => {
    if (!dateStr) return new Date();
    try {
      if (dateStr instanceof Date) return dateStr;

      const s = ('' + dateStr).trim();
      const [datePart, timePart] = s.split(' ');
      if (!datePart) return new Date();

      const parts = datePart.split('/');
      if (parts.length < 3) return new Date(s); // fallback

      let a = parseInt(parts[0], 10);
      let b = parseInt(parts[1], 10);
      const year = parseInt(parts[2], 10);

      let hours = 0, minutes = 0, seconds = 0;
      if (timePart) {
        [hours, minutes, seconds] = timePart.split(':').map(t => parseInt(t || 0, 10));
      }

      const build = (day, month) => new Date(year, month - 1, day, hours || 0, minutes || 0, seconds || 0);

      let dateObj;
      if (a > 12) {
        // a is clearly day
        dateObj = build(a, b);
      } else if (b > 12) {
        // b is clearly day (swap)
        dateObj = build(b, a);
      } else {
        // ambiguous: pick the one closer to "now" (helps choose sensible option)
        const d1 = build(a, b);
        const d2 = build(b, a);
        const now = Date.now();
        dateObj = Math.abs(now - d1.getTime()) <= Math.abs(now - d2.getTime()) ? d1 : d2;
      }

      return dateObj;
    } catch (e) {
      console.error("Date parsing error", e, dateStr);
      return new Date();
    }
  };

  // A temperature reading of exactly 0 is a sensor/logging glitch, not a real 0°C
  // reading — treat it as missing so it never enters High/Low/Avg or the trend chart.
  const isValidTemp = (t) => typeof t === 'number' && !Number.isNaN(t) && t !== 0;

  // Sample data by day with high, low, and average temperatures
  const sampleDataByDay = (dataToSample) => {
    if (dataToSample.length === 0) return [];

    const dayMap = {};

    // Group data by day
    dataToSample.forEach(item => {
      const dateKey = item.timestamp.toLocaleDateString('en-GB');
      if (!dayMap[dateKey]) {
        dayMap[dateKey] = [];
      }
      dayMap[dateKey].push(item);
    });

    const sampledData = [];

    // For each day, calculate high, low, and average temperatures
    Object.keys(dayMap)
      .sort((a, b) => new Date(b.split('/').reverse().join('-')) - new Date(a.split('/').reverse().join('-')))
      .forEach(dateKey => {
        const items = dayMap[dateKey];
        const validTempItems = items.filter(d => isValidTemp(d.temperature));
        const temps = validTempItems.map(d => d.temperature);
        const maxTemp = temps.length ? Math.max(...temps) : null;
        const minTemp = temps.length ? Math.min(...temps) : null;
        const avgTemp = temps.length ? temps.reduce((sum, t) => sum + t, 0) / temps.length : null;

        // Find the timestamp when highest temperature occurred
        const highTempItem = maxTemp !== null ? validTempItems.find(item => item.temperature === maxTemp) : null;
        const highTempTime = highTempItem ? highTempItem.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

        // Find the timestamp when lowest temperature occurred
        const lowTempItem = minTemp !== null ? validTempItems.find(item => item.temperature === minTemp) : null;
        const lowTempTime = lowTempItem ? lowTempItem.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

        // Find the timestamp closest to average temperature
        const avgTempItem = avgTemp !== null ? validTempItems.reduce((prev, curr) =>
          Math.abs(curr.temperature - avgTemp) < Math.abs(prev.temperature - avgTemp) ? curr : prev
        ) : null;
        const avgTempTime = avgTempItem ? avgTempItem.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

        const dayItem = {
          timestamp: items[0].timestamp,
          dateLabel: dateKey,
          tempHigh: maxTemp,
          tempHighTime: highTempTime,
          tempLow: minTemp,
          tempLowTime: lowTempTime,
          tempAvg: avgTemp,
          tempAvgTime: avgTempTime,
          humidity: items.reduce((sum, d) => sum + d.humidity, 0) / items.length,
          pressure: items.reduce((sum, d) => sum + d.pressure, 0) / items.length,
          gasIndex: items.reduce((sum, d) => sum + d.gasIndex, 0) / items.length,
          nh3: items.reduce((sum, d) => sum + d.nh3, 0) / items.length,
          nox: items.reduce((sum, d) => sum + d.nox, 0) / items.length,
          co: items.reduce((sum, d) => sum + d.co, 0) / items.length,
          co2: items.reduce((sum, d) => sum + d.co2, 0) / items.length,
          pm25: items.reduce((sum, d) => sum + d.pm25, 0) / items.length,
          dust: items.reduce((sum, d) => sum + d.dust, 0) / items.length,
          pm25Avg: items.reduce((sum, d) => sum + d.pm25Avg, 0) / items.length,
          coPpmAvg: items.reduce((sum, d) => sum + d.coPpmAvg, 0) / items.length,
          aqi: (() => {
            const avgAqi = items.reduce((sum, d) => sum + d.aqi, 0) / items.length;
            return avgAqi;
          })(),
          aqiCategory: (() => {
            const avgAqi = items.reduce((sum, d) => sum + d.aqi, 0) / items.length;
            const closest = items.reduce((prev, curr) =>
              Math.abs(curr.aqi - avgAqi) < Math.abs(prev.aqi - avgAqi) ? curr : prev
            );
            return closest.aqiCategory;
          })(),
          ip: items[0].ip
        };
        sampledData.push(dayItem);
      });

    return sampledData;
  };

  const fetchData = async (url) => {
    setLoading(true);
    setError(null);

    try {
      let csvUrl = url;
      if (!url || (typeof url === 'object')) {
          csvUrl = SHEET_URL;
      }

      const response = await fetch(csvUrl);
      // console.log("response",await response.text());

      if (!response.ok) throw new Error('Network response was not ok');
      const csvText = await response.text();

      const rawData = parseCSV(csvText);

      const parsedData = rawData
        .map((row) => {
          try {
            const dateVal = row['time_date'] || row['date_time'] || row['date'] || row['time'];
            if (!dateVal) return null;

            return {
              timestamp: parseDate(row['time_date'] || row['date_time'] || row['date'] || row['time']),
              temperature: parseFloat(row.temp || row.temperature) || 0,
              humidity: parseFloat(row.humi || row.humidity) || 0,
              pressure: parseFloat(row.pressure) || 0,
              gasIndex: parseFloat(row.gasindex || row.gas_index) || 0,
              nh3: parseFloat(row.nh3) || 0,
              nox: parseFloat(row.nox) || 0,
              co: parseFloat(row.co_ppm_avg) || parseFloat(row.co_mq7) || parseFloat(row.co) || 0,
              co2: parseFloat(row.co2_mg811) || parseFloat(row.co2_mq135) || parseFloat(row.co2) || 0,
              pm25: parseFloat(row.pm25_avg) || parseFloat(row.dust) || 0,
              dust: parseFloat(row.dust) || 0,
              pm25Avg: parseFloat(row.pm25_avg) || 0,
              coPpmAvg: parseFloat(row.co_ppm_avg) || 0,
              aqi: parseFloat(row.aqi) || 0,
              aqiCategory: row.aqi_category || '',
              ip: row.ip || ''
            };
          } catch (e) {
            return null;
          }
        })
        .filter((item) => item !== null)
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

      if (parsedData.length === 0) {
        setError("No valid data found in the CSV.");
      } else {
        setData(parsedData);
      }
      setLoading(false);

    } catch (err) {
      setError(`Failed to fetch data: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData(SHEET_URL);
  }, []);

  // Raw readings within the selected range, before any daily sampling is applied.
  const filteredRaw = useMemo(() => {
    let filtered = [...data];

    if (dateRange.start) {
      const startDate = new Date(dateRange.start);
      filtered = filtered.filter(d => d.timestamp >= startDate);
    }

    if (dateRange.end) {
      const endDate = new Date(dateRange.end);
      filtered = filtered.filter(d => d.timestamp <= endDate);
    }

    return filtered;
  }, [data, dateRange]);

  const filteredData = useMemo(() => {
    // Check if using default range (approximately last 30 days)
    const defaultRange = getDefault30DaysRange();
    const isDefaultRange = dateRange.start === defaultRange.start && dateRange.end === defaultRange.end;

    // Apply daily sampling for default range
    if (isDefaultRange && filteredRaw.length > 0) {
      return sampleDataByDay(filteredRaw);
    }

    return filteredRaw;
  }, [filteredRaw, dateRange]);

  // High/Low/Avg temperature across the *entire* selected range (independent of
  // daily sampling), so the Temperature card stays populated for any date filter.
  const tempRangeStats = useMemo(() => {
    const validTemp = filteredRaw.filter(d => isValidTemp(d.temperature));
    if (validTemp.length === 0) return null;

    let highItem = validTemp[0];
    let lowItem = validTemp[0];
    let sum = 0;
    validTemp.forEach(d => {
      if (d.temperature > highItem.temperature) highItem = d;
      if (d.temperature < lowItem.temperature) lowItem = d;
      sum += d.temperature;
    });
    const avg = sum / validTemp.length;
    const avgItem = validTemp.reduce((prev, curr) =>
      Math.abs(curr.temperature - avg) < Math.abs(prev.temperature - avg) ? curr : prev
    );

    const fmt = (ts) => ts.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

    return {
      high: highItem.temperature,
      highTime: fmt(highItem.timestamp),
      low: lowItem.temperature,
      lowTime: fmt(lowItem.timestamp),
      avg,
      avgTime: fmt(avgItem.timestamp),
    };
  }, [filteredRaw]);

  const chartData = useMemo(() => {
    return filteredData
      .slice(0, 100)
      .reverse()
      .map(d => ({
        time: d.dateLabel || d.timestamp.toLocaleString('en-GB', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit'
        }),
        timestamp: d.timestamp.getTime(),
        temperature: isValidTemp(d.temperature) ? d.temperature : (d.tempAvg ?? null),
        tempHigh: d.tempHigh ?? (isValidTemp(d.temperature) ? d.temperature : null),
        tempHighTime: d.tempHighTime,
        tempLow: d.tempLow ?? (isValidTemp(d.temperature) ? d.temperature : null),
        tempLowTime: d.tempLowTime,
        tempAvg: d.tempAvg ?? (isValidTemp(d.temperature) ? d.temperature : null),
        tempAvgTime: d.tempAvgTime,
        humidity: d.humidity,
        pressure: d.pressure,
        gasIndex: d.gasIndex,
        nh3: d.nh3,
        nox: d.nox,
        co: d.co,
        co2: d.co2,
      }));
  }, [filteredData]);

  // Special data preparation for Trend Pie Chart (Last 20 readings)
  const pieChartData = useMemo(() => {
    if (selectedMetric === 'temperature') {
      // For temperature, show high/low/avg distribution — rows with no valid (non-zero) reading are skipped
      return filteredData
        .filter(d => d.tempAvg != null || isValidTemp(d.temperature))
        .slice(0, 20)
        .map((d, index) => ({
          name: d.dateLabel || d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
          value: d.tempAvg ?? d[selectedMetric],
          high: d.tempHigh,
          low: d.tempLow
        }));
    }
    return filteredData.slice(0, 20).map((d, index) => ({
      name: d.dateLabel || d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      value: d[selectedMetric]
    }));
  }, [filteredData, selectedMetric]);

  const gasComparisonData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const recent = filteredData.slice(0, 20).reverse();
    return recent.map(d => ({
      time: d.dateLabel || d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      NH3: d.nh3,
      NOx: d.nox,
      CO: d.co,
      Dust: d.dust,
      AQI: d.aqi,
    }));
  }, [filteredData]);

  // Special Pie Data for Gas (Current Composition)
  const gasPieData = useMemo(() => {
      if (filteredData.length === 0) return [];
      const latest = filteredData[0];
      return [
          { name: 'NH3', value: latest.nh3 },
          { name: 'NOx', value: latest.nox },
          { name: 'CO', value: latest.co },
          { name: 'Dust', value: latest.dust },
          { name: 'AQI', value: latest.aqi },
      ];
  }, [filteredData]);

  const environmentalData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const recent = filteredData.slice(0, 30).reverse();
    return recent.map(d => ({
      time: d.dateLabel || d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      temp: d.tempAvg ?? (isValidTemp(d.temperature) ? d.temperature : null),
      humidity: d.humidity,
      pressure: d.pressure / 10, // Scale for better visualization
    }));
  }, [filteredData]);

  // Special Pie Data for Environmental (Current Composition - Note: Units differ)
  const envPieData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const latest = filteredData[0];
    return [
        { name: 'Temp', value: latest.tempAvg ?? (isValidTemp(latest.temperature) ? latest.temperature : 0) },
        { name: 'Humidity', value: latest.humidity },
        { name: 'Pressure (/10)', value: latest.pressure / 10 },
    ];
}, [filteredData]);

  // Pollutant profile: each gas expressed as its % share of the current PM2.5
  // (particulate, same µg/m³ unit as Dust) or AQI (the composite 0-500 score) reading,
  // rather than fixed arbitrary denominators — shows relative contribution, not raw magnitude.
  const radarData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const latest = filteredData[0];
    const pm25 = latest.pm25Avg || latest.pm25 || 0;
    const aqi = latest.aqi || 0;
    const share = (value, reference) => (reference ? Math.min((value / reference) * 100, 100) : 0);
    // Gas ppm readings are 1-3 orders of magnitude below the AQI/PM2.5 denominators, so their
    // literal % share collapses to a point on a linear radius. `plot` maps the same % onto a
    // log10 scale (floor 0.01%, ceiling 100%) so small-but-real shares stay legible — order and
    // relative differences are preserved, only the radius is log-compressed. Tooltip always shows
    // the true linear %.
    const LOG_FLOOR = 0.01, LOG_CEIL = 100;
    const logSpan = Math.log10(LOG_CEIL) - Math.log10(LOG_FLOOR);
    const toPlot = (pct) => {
      const clamped = Math.min(Math.max(pct, LOG_FLOOR), LOG_CEIL);
      return ((Math.log10(clamped) - Math.log10(LOG_FLOOR)) / logSpan) * 100;
    };
    return [
      { metric: 'Dust', value: share(latest.dust, pm25), plot: toPlot(share(latest.dust, pm25)), raw: latest.dust, unit: 'µg/m³', reference: 'PM2.5', refValue: pm25, fullMark: 100 },
      { metric: 'NH3', value: share(latest.nh3, aqi), plot: toPlot(share(latest.nh3, aqi)), raw: latest.nh3, unit: 'ppm', reference: 'AQI', refValue: aqi, fullMark: 100 },
      { metric: 'NOx', value: share(latest.nox, aqi), plot: toPlot(share(latest.nox, aqi)), raw: latest.nox, unit: 'ppm', reference: 'AQI', refValue: aqi, fullMark: 100 },
      { metric: 'CO', value: share(latest.co, aqi), plot: toPlot(share(latest.co, aqi)), raw: latest.co, unit: 'ppm', reference: 'AQI', refValue: aqi, fullMark: 100 },
    ];
  }, [filteredData]);

  const scatterData = useMemo(() => {
    return filteredData
      .filter(d => d.tempAvg != null || isValidTemp(d.temperature))
      .slice(0, 100)
      .map(d => ({
        temp: d.tempAvg ?? d.temperature,
        humidity: d.humidity,
        gasIndex: d.gasIndex,
      }));
  }, [filteredData]);

  const latestData = filteredData[0];
  const previousData = filteredData[1];

  // Most recent readings with a real (non-zero) temperature — used to back-fill the
  // Temperature tile when the latest raw row itself is an invalid 0°C reading.
  const validTempReadings = useMemo(() => filteredRaw.filter(d => isValidTemp(d.temperature)), [filteredRaw]);
  const latestValidTemp = validTempReadings[0]?.temperature ?? null;
  const previousValidTemp = validTempReadings[1]?.temperature ?? null;

  const calculateChange = (current, previous) => {
    if (!previous) return 0;
    return ((current - previous) / previous) * 100;
  };

  // Metrics assigned fixed categorical slots (identity, consistent everywhere they appear)
  const metrics = [
    { key: 'temperature', label: 'Temperature', unit: '°C', icon: Gauge, color: categorical[0] },
    { key: 'humidity', label: 'Humidity', unit: '%', icon: Droplets, color: categorical[1] },
    { key: 'pressure', label: 'Pressure', unit: 'hPa', icon: Gauge, color: categorical[2] },
    { key: 'gasIndex', label: 'Gas Index', unit: '', icon: Wind, color: categorical[3] },
    { key: 'nh3', label: 'NH3', unit: 'ppm', icon: Wind, color: categorical[4] },
    { key: 'nox', label: 'NOx', unit: 'ppm', icon: Wind, color: categorical[5] },
    { key: 'co', label: 'CO', unit: 'ppm', icon: Wind, color: categorical[6] },
    { key: 'co2', label: 'CO2', unit: 'ppm', icon: Activity, color: categorical[7] },
  ];

  // --- GENERIC CHART RENDERER ---
  const CustomTooltip = ({ active, payload, label, keys }) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div style={{ backgroundColor: tokens.tooltipBg, border: `1px solid ${tokens.tooltipBorder}`, color: tokens.tooltipText, padding: '8px 12px', borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.18)' }}>
          <p style={{ margin: '0 0 4px 0', fontSize: '12px', color: tokens.tooltipMuted }}>{data.time}</p>
          {payload.filter(entry => entry.value != null).map((entry, index) => (
            <div key={index} style={{ color: entry.color, fontSize: '12px', margin: '2px 0', fontWeight: 600 }}>
              {entry.name}: {typeof entry.value === 'number' ? entry.value.toFixed(2) : entry.value}
            </div>
          ))}
          
        </div>
      );
    }
    return null;
  };

  const RadarTooltip = ({ active, payload }) => {
    if (!active || !payload || !payload.length) return null;
    const d = payload[0].payload;
    return (
      <div style={{ backgroundColor: tokens.tooltipBg, border: `1px solid ${tokens.tooltipBorder}`, borderRadius: 8, padding: '8px 12px', boxShadow: '0 8px 24px rgba(0,0,0,0.25)' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: tokens.tooltipText }}>{d.metric}</div>
        <div style={{ fontSize: 12, color: tokens.tooltipMuted, marginTop: 2 }}>
          {typeof d.raw === 'number' ? d.raw.toFixed(2) : d.raw} {d.unit} &middot; {d.value.toFixed(1)}% of {d.reference}
        </div>
      </div>
    );
  };

  const renderGenericChart = (data, keys, type, pieData = null, pieNote = "", pieColors = null) => {
    const commonProps = {
      data: data,
      margin: { top: 10, right: 30, left: 0, bottom: 0 }
    };
    const legendStyle = { fontSize: 12, color: tokens.tick };

    switch (type) {
      case 'bar':
        return (
          <BarChart {...commonProps}>
             <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} />
             <XAxis dataKey="time" stroke={tokens.axis} tick={{ fill: tokens.tick, fontSize: 12 }} />
             <YAxis stroke={tokens.axis} tick={{ fill: tokens.tick }} />
             <Tooltip content={<CustomTooltip keys={keys} />} />
             <Legend wrapperStyle={legendStyle} />
             {keys.map((k, i) => (
                <Bar key={k.key} dataKey={k.key} name={k.name} fill={k.color} radius={[4, 4, 0, 0]} />
             ))}
          </BarChart>
        );
      case 'line':
        return (
          <LineChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} />
            <XAxis dataKey="time" stroke={tokens.axis} tick={{ fill: tokens.tick, fontSize: 12 }} />
            <YAxis stroke={tokens.axis} tick={{ fill: tokens.tick }} />
            <Tooltip content={<CustomTooltip keys={keys} />} />
            <Legend wrapperStyle={legendStyle} />
            {keys.map((k, i) => (
                <Line key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={k.color} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        );
      case 'pie': {
        if (!pieData || pieData.length === 0) return null;
        // Must be ResponsiveContainer's direct child — wrapping it in another
        // element stops Recharts from measuring/injecting real pixel dimensions.
        // Past 8 slots, fixed categorical hues would cycle and collide (CVD-unsafe),
        // so dense pies (e.g. 20 time-ordered readings) fall back to a one-hue,
        // light->dark ordinal ramp that encodes their sequence instead of identity.
        const isDense = pieData.length > 8;
        const baseColor = (keys && keys[0] && keys[0].color) || categorical[0];
        const colors = pieColors || (isDense ? buildSequentialRamp(baseColor, pieData.length, theme) : categorical);
        const total = pieData.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
        const topEntry = pieData.reduce(
          (max, d) => ((Number(d.value) || 0) > (Number(max?.value) || -Infinity) ? d : max),
          pieData[0]
        );
        const topPct = total ? ((Number(topEntry.value) || 0) / total * 100).toFixed(0) : '0';

        const PieTooltip = ({ active, payload }) => {
          if (!active || !payload || !payload.length) return null;
          const entry = payload[0];
          const idx = pieData.indexOf(entry.payload);
          const swatch = colors[(idx >= 0 ? idx : 0) % colors.length];
          const pct = total ? ((Number(entry.value) || 0) / total * 100).toFixed(1) : '0.0';
          return (
            <div style={{ backgroundColor: tokens.tooltipBg, border: `1px solid ${tokens.tooltipBorder}`, borderRadius: 8, padding: '8px 12px', boxShadow: '0 8px 24px rgba(0,0,0,0.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: tokens.tooltipText }}>
                <span style={{ width: 8, height: 8, borderRadius: 9999, backgroundColor: swatch, display: 'inline-block', flexShrink: 0 }} />
                {entry.name}
              </div>
              <div style={{ fontSize: 12, color: tokens.tooltipMuted, marginTop: 2 }}>
                {typeof entry.value === 'number' ? entry.value.toFixed(2) : entry.value} &middot; {pct}%
              </div>
            </div>
          );
        };

        const renderActiveShape = (shapeProps) => {
          const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = shapeProps;
          return (
            <Sector
              cx={cx}
              cy={cy}
              innerRadius={innerRadius}
              outerRadius={outerRadius + 6}
              startAngle={startAngle}
              endAngle={endAngle}
              fill={fill}
              cornerRadius={6}
              style={{ filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.35))' }}
            />
          );
        };

        return (
          <PieChart>
            <Pie
              data={pieData}
              cx="50%"
              cy="50%"
              innerRadius={68}
              outerRadius={106}
              paddingAngle={pieData.length > 1 ? 2.5 : 0}
              cornerRadius={6}
              labelLine={false}
              dataKey="value"
              nameKey="name"
              activeShape={renderActiveShape}
              inactiveShape={{ opacity: 0.45 }}
              label={isDense ? false : ({ cx, cy, midAngle, innerRadius, outerRadius, percent, index }) => {
                if (percent < 0.08) return null;
                const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
                const x = cx + radius * Math.cos(-midAngle * Math.PI / 180);
                const y = cy + radius * Math.sin(-midAngle * Math.PI / 180);
                return (
                  <text x={x} y={y} fill={getContrastText(colors[index % colors.length])} textAnchor="middle" dominantBaseline="central" style={{ fontSize: 12, fontWeight: 700 }}>
                    {`${(percent * 100).toFixed(0)}%`}
                  </text>
                );
              }}
            >
              {pieData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
              ))}
            </Pie>
            <text x="50%" y="46%" textAnchor="middle" dominantBaseline="central" style={{ fontSize: 13, fontWeight: 700, fill: tokens.tooltipText }}>
              {topEntry?.name}
            </text>
            <text x="50%" y="56%" textAnchor="middle" dominantBaseline="central" style={{ fontSize: 11, fontWeight: 500, fill: tokens.tooltipMuted }}>
              {topPct}% share
            </text>
            <Tooltip content={<PieTooltip />} />
            {!isDense && <Legend wrapperStyle={legendStyle} />}
          </PieChart>
        );
      }
      case 'area':
      default:
        return (
          <AreaChart {...commonProps}>
            <defs>
               {keys.map((k, i) => (
                 <linearGradient key={`grad-${k.key}`} id={`color-${k.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={k.color} stopOpacity={0.8}/>
                    <stop offset="95%" stopColor={k.color} stopOpacity={0}/>
                  </linearGradient>
               ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} />
            <XAxis dataKey="time" stroke={tokens.axis} angle={-45} textAnchor="end" height={80} tick={{ fill: tokens.tick, fontSize: 12 }} />
            <YAxis stroke={tokens.axis} tick={{ fill: tokens.tick }} />
            <Tooltip content={<CustomTooltip keys={keys} />} />
            <Legend wrapperStyle={legendStyle} />
            {keys.map((k, i) => (
               <Area key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={k.color} fillOpacity={0.6} fill={`url(#color-${k.key})`} strokeWidth={2} />
            ))}
          </AreaChart>
        );
    }
  };

  // Main Trend Chart Logic (Special case because it changes data keys dynamically)
  const renderTrendChart = () => {
     // Special handling for temperature to show high, low, and average
     if (selectedMetric === 'temperature') {
       const keys = [
         { key: 'tempHigh', color: categorical[5], name: 'High' },
         { key: 'tempLow', color: categorical[0], name: 'Low' },
         { key: 'tempAvg', color: categorical[2], name: 'Average' }
       ];
       const pieNote = `*Daily insights: High/Low/Avg temperatures with average time`;
       return renderGenericChart(chartData, keys, graphType, pieChartData, pieNote);
     }

     const keys = [{ key: selectedMetric, color: metrics.find(m => m.key === selectedMetric)?.color || categorical[0], name: metrics.find(m => m.key === selectedMetric)?.label }];
     const pieNote = `*Pie chart shows distribution of last 20 readings for ${selectedMetric}`;
     return renderGenericChart(chartData, keys, graphType, pieChartData, pieNote);
  };

  const trendPieNote = selectedMetric === 'temperature'
    ? '*Daily insights: High/Low/Avg temperatures with average time'
    : `*Pie chart shows distribution of last 20 readings for ${selectedMetric}`;


  if (loading) {
    return (
      <div className="min-h-screen w-full bg-gradient-to-br from-slate-50 via-blue-50 to-slate-100 dark:from-slate-950 dark:via-purple-950 dark:to-slate-950 flex items-center justify-center transition-colors duration-300">
        <div className="text-slate-700 dark:text-white text-xl flex items-center gap-3">
          <RefreshCw className="animate-spin" />
          Loading data...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-50 via-blue-50 to-slate-100 dark:from-slate-950 dark:via-purple-950 dark:to-slate-950 p-3 sm:p-4 md:p-6 overflow-x-hidden transition-colors duration-300">
      <div className="w-full mx-auto space-y-4 sm:space-y-6">
        {/* Header */}
        <div className="bg-white/85 dark:bg-gradient-to-r dark:from-slate-800/90 dark:to-purple-900/50 backdrop-blur-md rounded-2xl p-4 sm:p-6 shadow-xl border border-slate-200/70 dark:border-purple-500/20 transition-colors duration-300">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 shadow-lg flex-shrink-0">
                  <Wind className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-400 dark:to-purple-400 leading-tight">
                    AeroSense
                  </h1>
                  <p className="text-[11px] sm:text-xs font-semibold tracking-widest uppercase text-slate-500 dark:text-slate-400">
                    Air Quality Monitoring
                  </p>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-300 flex items-center gap-2 text-sm sm:text-base mt-2">
                <Activity className="w-4 h-4 text-emerald-500 dark:text-green-400 animate-pulse flex-shrink-0" />
                Live monitoring &bull; {filteredData.length.toLocaleString()} data points
              </p>
            </div>

            {/* Right controls: theme toggle + account menu */}
            <div className="flex items-center gap-2 sm:gap-3 self-end md:self-auto">
              <button
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label="Toggle color theme"
                className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:hover:bg-slate-700/80 dark:text-white transition shadow-sm border border-slate-200 dark:border-slate-600"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="relative" ref={accountRef}>
                <button
                  ref={accountBtnRef}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    // position the menu fixed so it won't be clipped by parent stacking contexts
                    setMenuPos({
                      top: rect.bottom + 8,
                      right: window.innerWidth - rect.right + 8
                    });
                    setAccountOpen((s) => !s);
                  }}
                  className="flex items-center gap-2 sm:gap-3 bg-gradient-to-br from-purple-600 to-pink-500 hover:opacity-95 text-white px-2.5 sm:px-3 py-2 rounded-xl transition shadow-lg"
                >
                  <div className="rounded-full w-8 h-8 sm:w-9 sm:h-9 bg-white/15 flex items-center justify-center text-white font-semibold">A</div>
                  <div className="hidden md:block text-sm text-white font-medium">admin</div>
                  <ChevronDown className="w-4 h-4 text-white" />
                </button>

                {accountOpen && menuPos &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: `${menuPos.top}px`,
              right: `${menuPos.right}px`,
              zIndex: 2147483647 // max safe z-index
            }}
            className="w-44 rounded-lg py-2 shadow-2xl backdrop-blur-md border border-slate-200 dark:border-white/12 bg-white/95 dark:bg-slate-800/95"
          >
            <button
              onClick={() => { setAccountOpen(false); onLogout?.(); }}
              className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-white/90 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>,
          document.body
        )
}

              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 dark:bg-red-900/50 border border-red-300 dark:border-red-500 text-red-700 dark:text-red-200 p-4 rounded-xl backdrop-blur-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* Air Quality Index Snapshot */}
        {latestData && (() => {
          const aqiValue = latestData.aqi || 0;
          const aqiStatus = getAqiStatus(aqiValue, latestData.aqiCategory);
          const pollutantCards = [
            { key: 'dust', label: 'Dust', value: latestData.dust, unit: 'µg/m³', icon: CloudFog, color: categorical[0] },
            { key: 'pm25Avg', label: 'PM2.5 (Avg)', value: latestData.pm25Avg, unit: 'µg/m³', icon: Droplets, color: categorical[4] },
            { key: 'coPpmAvg', label: 'CO (Avg)', value: latestData.coPpmAvg, unit: 'ppm', icon: Flame, color: categorical[7] },
          ];

          return (
            <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-xl border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                Air Quality Index Snapshot
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                {pollutantCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.key}
                      className="relative overflow-hidden bg-slate-50 dark:bg-slate-900/60 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-700/50 hover:border-slate-300 dark:hover:border-slate-500/50 transition shadow-sm"
                    >
                      <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: card.color }} />
                      <Icon className="absolute -right-3 -bottom-3 w-20 h-20 opacity-[0.08] dark:opacity-[0.07]" style={{ color: card.color }} />
                      <div className="flex items-center gap-2 mb-3">
                        <div className="p-2 rounded-lg" style={{ backgroundColor: `${card.color}20` }}>
                          <Icon className="w-4 h-4" style={{ color: card.color }} />
                        </div>
                        <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-medium">{card.label}</span>
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white relative">
                        {card.value.toFixed(2)}
                        <span className="text-sm text-slate-500 dark:text-slate-400 ml-1 font-normal">{card.unit}</span>
                      </div>
                    </div>
                  );
                })}

                {/* AQI hero card with severity gauge + status badge */}
                <div
                  className="relative overflow-hidden bg-slate-50 dark:bg-slate-900/60 rounded-2xl p-4 sm:p-5 border transition shadow-sm"
                  style={{ borderColor: `${aqiStatus.color}60` }}
                >
                  <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: aqiStatus.color }} />
                  <Gauge className="absolute -right-3 -bottom-3 w-20 h-20 opacity-[0.08] dark:opacity-[0.07]" style={{ color: aqiStatus.color }} />
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-lg" style={{ backgroundColor: `${aqiStatus.color}20` }}>
                        <Gauge className="w-4 h-4" style={{ color: aqiStatus.color }} />
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-medium">AQI</span>
                    </div>
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: `${aqiStatus.color}25`, color: aqiStatus.color }}
                    >
                      {aqiStatus.label}
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white relative mb-3">
                    {aqiValue.toFixed(0)}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.min((aqiValue / 500) * 100, 100)}%`, backgroundColor: aqiStatus.color }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Current Metrics */}
        {latestData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              const isTemp = metric.key === 'temperature';
              const currentValue = isTemp
                ? (latestData.tempAvg ?? latestValidTemp)
                : latestData[metric.key];
              const previousValue = isTemp
                ? (previousData ? (previousData.tempAvg ?? previousValidTemp) : currentValue)
                : (previousData ? previousData[metric.key] : currentValue);
              const change = currentValue != null ? calculateChange(currentValue, previousValue) : 0;
              const isPositive = change > 0;

              return (
                <div
                  key={metric.key}
                  className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-5 shadow-md hover:shadow-lg transition cursor-pointer border border-slate-200/70 dark:border-slate-700/50 hover:border-slate-300 dark:hover:border-purple-500/50"
                  onClick={() => setSelectedMetric(metric.key)}
                  style={{
                    borderLeft: selectedMetric === metric.key ? `4px solid ${metric.color}` : undefined
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-lg" style={{ backgroundColor: `${metric.color}20` }}>
                        <Icon className="w-4 h-4" style={{ color: metric.color }} />
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 text-xs sm:text-sm font-medium">{metric.label}</span>
                    </div>
                    {change !== 0 && (
                      <div className={`flex items-center gap-1 text-xs ${isPositive ? 'text-emerald-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                        {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {Math.abs(change).toFixed(1)}%
                      </div>
                    )}
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                    {currentValue != null ? currentValue.toFixed(2) : '—'}
                    <span className="text-sm text-slate-500 dark:text-slate-400 ml-1 font-normal">{metric.unit}</span>
                  </div>
                  {metric.key === 'temperature' && tempRangeStats && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 space-y-1">
                      <div>High: <span className="font-semibold" style={{ color: categorical[5] }}>{tempRangeStats.high.toFixed(1)}°C</span></div>
                      <div>Low: <span className="font-semibold" style={{ color: categorical[0] }}>{tempRangeStats.low.toFixed(1)}°C</span></div>
                      <div>Avg: <span className="font-semibold" style={{ color: categorical[2] }}>{tempRangeStats.avg.toFixed(1)}°C</span></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Date Range Filter */}
        <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-5 shadow-md border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
          <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-end">
            <div className="flex-1">
              <label className="text-slate-600 dark:text-slate-300 text-sm mb-2 block font-medium flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Start Date
              </label>
              <input
                type="datetime-local"
                value={dateRange.start}
                onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                className="w-full bg-white dark:bg-slate-700/50 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-300 dark:border-slate-600"
              />
            </div>
            <div className="flex-1">
              <label className="text-slate-600 dark:text-slate-300 text-sm mb-2 block font-medium flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                End Date
              </label>
              <input
                type="datetime-local"
                value={dateRange.end}
                onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                className="w-full bg-white dark:bg-slate-700/50 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-300 dark:border-slate-600"
              />
            </div>
            <button
              onClick={() => setDateRange({ start: '', end: '' })}
              className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/50 dark:hover:bg-slate-600/50 text-slate-700 dark:text-white px-6 py-2.5 rounded-xl transition border border-slate-300 dark:border-slate-600 font-medium"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {/* Main Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
          {/* Selected Metric Trend */}
          <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-md border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-4">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-purple-500 dark:text-purple-400" />
                {metrics.find(m => m.key === selectedMetric)?.label} Trend
              </h2>

              {/* MASTER DROP DOWN FOR GRAPH TYPE */}
              <div className="relative">
                <select
                  value={graphType}
                  onChange={(e) => setGraphType(e.target.value)}
                  className="appearance-none bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-white py-2 pl-4 pr-10 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-300 dark:border-slate-600 font-medium transition"
                >
                  <option value="area">Area Chart</option>
                  <option value="line">Line Chart</option>
                  <option value="bar">Bar Chart</option>
                  <option value="pie">Pie Chart</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-700 dark:text-white">
                  {graphType === 'area' && <Activity className="w-4 h-4" />}
                  {graphType === 'line' && <LineIcon className="w-4 h-4" />}
                  {graphType === 'bar' && <BarChart3 className="w-4 h-4" />}
                  {graphType === 'pie' && <PieIcon className="w-4 h-4" />}
                </div>
              </div>
            </div>

            <ResponsiveContainer width="100%" height={300}>
              {renderTrendChart()}
            </ResponsiveContainer>
            {graphType === 'pie' && (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-2">{trendPieNote}</p>
            )}
          </div>

          {/* Gas Pollutants Comparison */}
          <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-md border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Wind className="w-5 h-5 text-emerald-500 dark:text-green-400" />
              Gas Pollutants Comparison
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              {renderGenericChart(
                gasComparisonData,
                [
                  { key: 'NH3', color: categorical[4], name: 'NH3' },
                  { key: 'NOx', color: categorical[5], name: 'NOx' },
                  { key: 'CO', color: categorical[6], name: 'CO' },
                  { key: 'Dust', color: categorical[0], name: 'Dust' },
                  { key: 'AQI', color: categorical[3], name: 'AQI' },
                ],
                graphType,
                gasPieData,
                "*Pie shows current gas composition",
                [categorical[4], categorical[5], categorical[6], categorical[0], categorical[3]]
              )}
            </ResponsiveContainer>
            {graphType === 'pie' && (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-2">*Pie shows current gas composition</p>
            )}
          </div>

          {/* Environmental Conditions */}
          <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-md border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Gauge className="w-5 h-5 text-blue-500 dark:text-blue-400" />
              Environmental Conditions
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              {renderGenericChart(
                environmentalData,
                [
                  { key: 'temp', color: categorical[0], name: 'Temperature (°C)' },
                  { key: 'humidity', color: categorical[1], name: 'Humidity (%)' },
                  { key: 'pressure', color: categorical[2], name: 'Pressure (x10 hPa)' },
                ],
                graphType,
                envPieData,
                "*Pie shows current environmental profile",
                [categorical[0], categorical[1], categorical[2]]
              )}
            </ResponsiveContainer>
            {graphType === 'pie' && (
              <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-2">*Pie shows current environmental profile</p>
            )}
          </div>

          {/* Air Quality Radar */}
          <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-md border border-slate-200/70 dark:border-slate-700/50 transition-colors duration-300">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-500 dark:text-yellow-400" />
              Current Air Quality Profile
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              <RadarChart data={radarData}>
                <PolarGrid stroke={tokens.grid} />
                <PolarAngleAxis dataKey="metric" tick={{ fill: tokens.tick, fontSize: 12 }} />
                <PolarRadiusAxis tick={false} axisLine={false} />
                <Radar name="Share of PM2.5 / AQI" dataKey="plot" stroke={categorical[4]} fill={categorical[4]} fillOpacity={0.5} />
                <Tooltip content={<RadarTooltip />} />
              </RadarChart>
            </ResponsiveContainer>
            <p className="text-center text-xs text-slate-500 dark:text-slate-400 mt-2">*Dust shown as % of PM2.5; NH3/NOx/CO shown as % of AQI, log-scaled axis — hover for exact values</p>
          </div>

          {/* Temperature vs Humidity Correlation */}
          <div className="bg-white/90 dark:bg-gradient-to-br dark:from-slate-800/90 dark:to-slate-900/90 backdrop-blur-sm rounded-2xl p-4 sm:p-6 shadow-md border border-slate-200/70 dark:border-slate-700/50 lg:col-span-2 transition-colors duration-300">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
              Temperature vs Humidity Correlation
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke={tokens.grid} />
                <XAxis
                  type="number"
                  dataKey="temp"
                  name="Temperature"
                  unit="°C"
                  stroke={tokens.axis}
                  tick={{ fill: tokens.tick }}
                />
                <YAxis
                  type="number"
                  dataKey="humidity"
                  name="Humidity"
                  unit="%"
                  stroke={tokens.axis}
                  tick={{ fill: tokens.tick }}
                />
                <ZAxis type="number" dataKey="gasIndex" range={[50, 400]} name="Gas Index" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{
                    backgroundColor: tokens.tooltipBg,
                    border: `1px solid ${categorical[1]}`,
                    borderRadius: '12px',
                    color: tokens.tooltipText,
                    padding: '12px',
                    boxShadow: `0 10px 40px ${categorical[1]}40`
                  }}
                  itemStyle={{
                    color: tokens.tooltipText,
                    fontSize: '14px',
                    fontWeight: '600'
                  }}
                  labelStyle={{
                    color: categorical[1],
                    fontSize: '14px',
                    fontWeight: 'bold',
                    marginBottom: '8px'
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: tokens.tick }} />
                <Scatter name="Readings" data={scatterData} fill={categorical[1]} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>
    </div>
  );
};

export default App;
