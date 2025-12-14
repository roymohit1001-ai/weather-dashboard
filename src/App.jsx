import React, { useState, useEffect, useMemo } from 'react';
import { 
  LineChart, Line, 
  BarChart, Bar, 
  AreaChart, Area, 
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, 
  RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, 
  ScatterChart, Scatter, ZAxis 
} from 'recharts';
import { createPortal } from 'react-dom';

import { Calendar, Droplets, Gauge, Wind, AlertCircle, RefreshCw, TrendingUp, TrendingDown, Activity, Zap, BarChart3, PieChart as PieIcon, LineChart as LineIcon, LogOut, User, ChevronDown } from 'lucide-react';

const ITEMS_PER_PAGE = 50;
// Using the provided Google Sheets URL
//const SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRh0f1P9TTor8cUKK9YqZzvz91_waTAcpADbuQZWz6XZrWOiZe7BdGVwelR3unpYUOi31PrG1deLfit/pub?output=csv';

const SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTTLtvOCIZMhY9EEuPDONeTdOUiihxKytmR1iZo0N-ZsjNQ8BHagI887Jho_oFs45aTE133nWGvZK4r/pub?output=csv';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d', '#ffc658', '#8dd1e1'];

const App = ({ onLogout }) => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedMetric, setSelectedMetric] = useState('temperature');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  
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

  const filteredData = useMemo(() => {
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

  const chartData = useMemo(() => {
    return filteredData
      .slice(0, 100)
      .reverse()
      .map(d => ({
        time: d.timestamp.toLocaleString('en-GB', { 
          day: '2-digit', 
          month: '2-digit', 
          hour: '2-digit', 
          minute: '2-digit' 
        }),
        timestamp: d.timestamp.getTime(),
        temperature: d.temperature,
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
    return filteredData.slice(0, 20).map((d, index) => ({
      name: d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      value: d[selectedMetric]
    }));
  }, [filteredData, selectedMetric]);

  const gasComparisonData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const recent = filteredData.slice(0, 20).reverse();
    return recent.map(d => ({
      time: d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      NH3: d.nh3,
      NOx: d.nox,
      CO: d.co,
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
      ];
  }, [filteredData]);

  const environmentalData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const recent = filteredData.slice(0, 30).reverse();
    return recent.map(d => ({
      time: d.timestamp.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      temp: d.temperature,
      humidity: d.humidity,
      pressure: d.pressure / 10, // Scale for better visualization
    }));
  }, [filteredData]);

  // Special Pie Data for Environmental (Current Composition - Note: Units differ)
  const envPieData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const latest = filteredData[0];
    return [
        { name: 'Temp', value: latest.temperature },
        { name: 'Humidity', value: latest.humidity },
        { name: 'Pressure (/10)', value: latest.pressure / 10 },
    ];
}, [filteredData]);

  const radarData = useMemo(() => {
    if (filteredData.length === 0) return [];
    const latest = filteredData[0];
    return [
      { metric: 'Temp', value: (latest.temperature / 50) * 100, fullMark: 100 },
      { metric: 'Humidity', value: latest.humidity, fullMark: 100 },
      { metric: 'Pressure', value: ((latest.pressure - 900) / 200) * 100, fullMark: 100 },
      { metric: 'Gas Index', value: (latest.gasIndex / 10) * 100, fullMark: 100 },
      { metric: 'CO2', value: Math.min((Math.abs(latest.co2) / 5000) * 100, 100), fullMark: 100 },
    ];
  }, [filteredData]);

  const scatterData = useMemo(() => {
    return filteredData.slice(0, 100).map(d => ({
      temp: d.temperature,
      humidity: d.humidity,
      gasIndex: d.gasIndex,
    }));
  }, [filteredData]);

  const latestData = filteredData[0];
  const previousData = filteredData[1];

  const calculateChange = (current, previous) => {
    if (!previous) return 0;
    return ((current - previous) / previous) * 100;
  };

  const metrics = [
    { key: 'temperature', label: 'Temperature', unit: '°C', icon: Gauge, color: '#ef4444' },
    { key: 'humidity', label: 'Humidity', unit: '%', icon: Droplets, color: '#3b82f6' },
    { key: 'pressure', label: 'Pressure', unit: 'hPa', icon: Gauge, color: '#8b5cf6' },
    { key: 'gasIndex', label: 'Gas Index', unit: '', icon: Wind, color: '#f59e0b' },
    { key: 'nh3', label: 'NH3', unit: 'ppm', icon: Wind, color: '#10b981' },
    { key: 'nox', label: 'NOx', unit: 'ppm', icon: Wind, color: '#ec4899' },
    { key: 'co', label: 'CO', unit: 'ppm', icon: Wind, color: '#f97316' },
    { key: 'co2', label: 'CO2', unit: 'ppm', icon: Activity, color: '#06b6d4' },
  ];

  // --- GENERIC CHART RENDERER ---
  const renderGenericChart = (data, keys, type, pieData = null, pieNote = "") => {
    const commonProps = {
      data: data,
      margin: { top: 10, right: 30, left: 0, bottom: 0 }
    };

    switch (type) {
      case 'bar':
        return (
          <BarChart {...commonProps}>
             <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
             <XAxis dataKey="time" stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 12 }} />
             <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8' }} />
             <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', color: '#fff' }} />
             <Legend />
             {keys.map((k, i) => (
                <Bar key={k.key} dataKey={k.key} name={k.name} fill={k.color} radius={[4, 4, 0, 0]} />
             ))}
          </BarChart>
        );
      case 'line':
        return (
          <LineChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
            <XAxis dataKey="time" stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 12 }} />
            <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8' }} />
            <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', color: '#fff' }} />
            <Legend />
            {keys.map((k, i) => (
                <Line key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={k.color} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        );
      case 'pie':
        if (!pieData) return null;
        return (
          <div className="flex justify-center items-center h-full relative">
            <PieChart width={400} height={300}>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                labelLine={false}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
                nameKey="name"
                label={({ cx, cy, midAngle, innerRadius, outerRadius, percent }) => {
                  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                  const x = cx + radius * Math.cos(-midAngle * Math.PI / 180);
                  const y = cy + radius * Math.sin(-midAngle * Math.PI / 180);
                  return percent > 0.05 ? (
                    <text x={x} y={y} fill="white" textAnchor={x > cx ? 'start' : 'end'} dominantBaseline="central">
                      {`${(percent * 100).toFixed(0)}%`}
                    </text>
                  ) : null;
                }}
              >
                {pieData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', color: '#fff' }} />
            </PieChart>
            {pieNote && <div className="text-slate-400 text-xs absolute bottom-0">{pieNote}</div>}
          </div>
        );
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
            <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
            <XAxis dataKey="time" stroke="#94a3b8" angle={-45} textAnchor="end" height={80} tick={{ fill: '#94a3b8', fontSize: 12 }} />
            <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8' }} />
            <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #475569', borderRadius: '12px', color: '#fff' }} />
            <Legend />
            {keys.map((k, i) => (
               <Area key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={k.color} fillOpacity={0.6} fill={`url(#color-${k.key})`} strokeWidth={2} />
            ))}
          </AreaChart>
        );
    }
  };

  // Main Trend Chart Logic (Special case because it changes data keys dynamically)
  const renderTrendChart = () => {
     const keys = [{ key: selectedMetric, color: metrics.find(m => m.key === selectedMetric)?.color || '#8884d8', name: metrics.find(m => m.key === selectedMetric)?.label }];
     const pieNote = `*Pie chart shows distribution of last 20 readings for ${selectedMetric}`;
     // For Trend, the generic chart handles it, but we pass chartData specifically
     return renderGenericChart(chartData, keys, graphType, pieChartData, pieNote);
  };


  if (loading) {
    return (
      <div className="min-h-screen w-full bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="text-white text-xl flex items-center gap-3">
          <RefreshCw className="animate-spin" />
          Loading data...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 p-4 md:p-6 overflow-x-hidden">
      <div className="w-full mx-auto space-y-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-800/90 to-purple-900/50 backdrop-blur-sm rounded-2xl p-6 shadow-2xl border border-purple-500/20">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h1 className="text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400 mb-2">
                Air Quality Monitoring System
              </h1>
              <p className="text-slate-300 flex items-center gap-2">
                <Activity className="w-4 h-4 text-green-400 animate-pulse" />
                Live monitoring • {filteredData.length.toLocaleString()} data points
              </p>
            </div>

            {/* Right controls: small refresh + account menu */}
            <div className="flex items-center gap-3">
              {/* <button
                onClick={() => fetchData(SHEET_URL)}
                title="Refresh data"
                className="flex items-center gap-2 bg-slate-700/60 hover:bg-slate-700/80 text-white px-3 py-2 rounded-xl transition shadow-sm border border-slate-600"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden sm:inline text-sm">Refresh</span>
              </button> */}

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
                  className="flex items-center gap-3 bg-gradient-to-br from-purple-600 to-pink-500 hover:opacity-95 text-white px-3 py-2 rounded-xl transition shadow-lg"
                >
                  <div className="rounded-full w-9 h-9 bg-white/10 flex items-center justify-center text-white font-semibold">A</div>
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
            className="w-44 rounded-lg py-2 shadow-2xl backdrop-blur-md border border-white/12 bg-slate-800/95"
          >
            {/* <button
              onClick={() => { fetchData(SHEET_URL); setAccountOpen(false); }}
              className="w-full text-left px-4 py-2 text-sm text-white/90 hover:bg-white/10 flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh data
            </button> */}

            <button
              onClick={() => { setAccountOpen(false); onLogout?.(); }}
              className="w-full text-left px-4 py-2 text-sm text-white/90 hover:bg-white/10 flex items-center gap-2"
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
          <div className="bg-red-900/50 border border-red-500 text-red-200 p-4 rounded-xl backdrop-blur-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5" />
            {error}
          </div>
        )}

        {/* Current Metrics */}
        {latestData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              const currentValue = latestData[metric.key];
              const previousValue = previousData ? previousData[metric.key] : currentValue;
              const change = calculateChange(currentValue, previousValue);
              const isPositive = change > 0;
              
              return (
                <div
                  key={metric.key}
                  className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-5 shadow-xl hover:shadow-2xl transition cursor-pointer border border-slate-700/50 hover:border-purple-500/50"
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
                      <span className="text-slate-400 text-sm font-medium">{metric.label}</span>
                    </div>
                    {change !== 0 && (
                      <div className={`flex items-center gap-1 text-xs ${isPositive ? 'text-green-400' : 'text-red-400'}`}>
                        {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {Math.abs(change).toFixed(1)}%
                      </div>
                    )}
                  </div>
                  <div className="text-3xl font-bold text-white">
                    {currentValue.toFixed(2)}
                    <span className="text-sm text-slate-400 ml-1 font-normal">{metric.unit}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Date Range Filter */}
        <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-5 shadow-xl border border-slate-700/50">
          <div className="flex flex-col md:flex-row gap-4 items-end">
            <div className="flex-1">
              <label className="text-slate-300 text-sm mb-2 block font-medium flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Start Date
              </label>
              <input
                type="datetime-local"
                value={dateRange.start}
                onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
                className="w-full bg-slate-700/50 text-white px-4 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-600"
              />
            </div>
            <div className="flex-1">
              <label className="text-slate-300 text-sm mb-2 block font-medium flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                End Date
              </label>
              <input
                type="datetime-local"
                value={dateRange.end}
                onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
                className="w-full bg-slate-700/50 text-white px-4 py-2.5 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-600"
              />
            </div>
            <button
              onClick={() => setDateRange({ start: '', end: '' })}
              className="bg-slate-700/50 hover:bg-slate-600/50 text-white px-6 py-2.5 rounded-xl transition border border-slate-600"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {/* Main Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Selected Metric Trend */}
          <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-slate-700/50">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-4">
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-purple-400" />
                {metrics.find(m => m.key === selectedMetric)?.label} Trend
              </h2>
              
              {/* MASTER DROP DOWN FOR GRAPH TYPE */}
              <div className="relative">
                <select
                  value={graphType}
                  onChange={(e) => setGraphType(e.target.value)}
                  className="appearance-none bg-slate-700 hover:bg-slate-600 text-white py-2 pl-4 pr-10 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500 border border-slate-600 font-medium transition"
                >
                  <option value="area">Area Chart</option>
                  <option value="line">Line Chart</option>
                  <option value="bar">Bar Chart</option>
                  <option value="pie">Pie Chart</option>
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-white">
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
          </div>

          {/* Gas Pollutants Comparison */}
          <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-slate-700/50">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <Wind className="w-5 h-5 text-green-400" />
              Gas Pollutants Comparison
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              {renderGenericChart(
                  gasComparisonData, 
                  [
                      { key: 'NH3', color: '#10b981', name: 'NH3' },
                      { key: 'NOx', color: '#ec4899', name: 'NOx' },
                      { key: 'CO', color: '#f97316', name: 'CO' },
                  ], 
                  graphType,
                  gasPieData,
                  "*Pie shows current gas composition"
              )}
            </ResponsiveContainer>
          </div>

          {/* Environmental Conditions */}
          <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-slate-700/50">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <Gauge className="w-5 h-5 text-blue-400" />
              Environmental Conditions
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              {renderGenericChart(
                  environmentalData,
                  [
                      { key: 'temp', color: '#ef4444', name: 'Temperature (°C)' },
                      { key: 'humidity', color: '#3b82f6', name: 'Humidity (%)' },
                      { key: 'pressure', color: '#8b5cf6', name: 'Pressure (x10 hPa)' },
                  ],
                  graphType,
                  envPieData,
                  "*Pie shows current environmental profile"
              )}
            </ResponsiveContainer>
          </div>

          {/* Air Quality Radar */}
          <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-slate-700/50">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-yellow-400" />
              Current Air Quality Profile
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#475569" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                <PolarRadiusAxis tick={{ fill: '#94a3b8' }} />
                <Radar name="Current Values" dataKey="value" stroke="#8b5cf6" fill="#8b5cf6" fillOpacity={0.6} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          {/* Temperature vs Humidity Correlation */}
          <div className="bg-gradient-to-br from-slate-800/90 to-slate-900/90 backdrop-blur-sm rounded-2xl p-6 shadow-xl border border-slate-700/50 lg:col-span-2">
            <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-cyan-400" />
              Temperature vs Humidity Correlation
            </h2>
            <ResponsiveContainer width="100%" height={300}>
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                <XAxis 
                  type="number" 
                  dataKey="temp" 
                  name="Temperature" 
                  unit="°C" 
                  stroke="#94a3b8"
                  tick={{ fill: '#94a3b8' }}
                />
                <YAxis 
                  type="number" 
                  dataKey="humidity" 
                  name="Humidity" 
                  unit="%" 
                  stroke="#94a3b8"
                  tick={{ fill: '#94a3b8' }}
                />
                <ZAxis type="number" dataKey="gasIndex" range={[50, 400]} name="Gas Index" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '2px solid #06b6d4',
                    borderRadius: '12px',
                    color: '#fff',
                    padding: '12px',
                    boxShadow: '0 10px 40px rgba(6, 182, 212, 0.4)'
                  }}
                  itemStyle={{
                    color: '#fff',
                    fontSize: '14px',
                    fontWeight: '600'
                  }}
                  labelStyle={{
                    color: '#06b6d4',
                    fontSize: '14px',
                    fontWeight: 'bold',
                    marginBottom: '8px'
                  }}
                />
                <Legend />
                <Scatter name="Readings" data={scatterData} fill="#06b6d4" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>
    </div>
  );
};

export default App;