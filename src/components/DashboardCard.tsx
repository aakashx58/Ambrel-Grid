import React, { useState } from 'react';
import {
  LayoutDashboard,
  Zap,
  BatteryCharging,
  Waypoints,
  Settings,
  ArrowRight,
  Wind,
  Sun,
  Waves,
  Cpu,
  Check,
} from 'lucide-react';
import { AmbrelLogoMark } from './Icons';

type NavTab = 'Dashboard' | 'Generation' | 'Storage' | 'Transmission' | 'Settings';

interface TabData {
  kpis: { label: string; value: string; unit?: string; delta: string }[];
  payout: string;
  bars: { label: string; pct: number; mwh: string }[];
  news: { date: string; title: string; summary: string }[];
}

const TAB_DATA: Record<NavTab, TabData> = {
  Dashboard: {
    kpis: [
      { label: 'Total Output', value: '19,270', unit: 'MWh', delta: '+6.4%' },
      { label: 'Stored', value: '284', unit: 'MWh', delta: '+11.2%' },
      { label: 'Peak Load', value: '1,140', unit: 'MW', delta: 'Balanced' },
      { label: 'Credits', value: '12.45K', delta: '+4.8%' },
    ],
    payout: '$5,343.00',
    bars: [
      { label: 'Apr 12', pct: 86, mwh: '4,810 MWh' },
      { label: 'Apr 13', pct: 58, mwh: '3,920 MWh' },
      { label: 'Apr 14', pct: 36, mwh: '3,140 MWh' },
      { label: 'Apr 15', pct: 24, mwh: '2,480 MWh' },
      { label: 'Apr 17', pct: 14, mwh: '1,920 MWh' },
    ],
    news: [
      {
        date: 'Apr 17',
        title: 'Nordic Interconnector Phase II synchronized',
        summary: 'Automated routing cut curtailment by 18% across coastal wind corridors overnight.',
      },
      {
        date: 'Apr 15',
        title: 'Grid-scale LFP reserve expansion live',
        summary: '40 MWh battery clusters now dispatch within 42 milliseconds during evening peak shifts.',
      },
    ],
  },
  Generation: {
    kpis: [
      { label: 'Total Output', value: '21,840', unit: 'MWh', delta: '+9.1%' },
      { label: 'Wind Share', value: '11,420', unit: 'MWh', delta: '52.3%' },
      { label: 'Solar Share', value: '7,610', unit: 'MWh', delta: '34.8%' },
      { label: 'Hydro Base', value: '2,810', unit: 'MWh', delta: '12.9%' },
    ],
    payout: '$6,128.40',
    bars: [
      { label: 'Apr 12', pct: 92, mwh: '5,240 MWh' },
      { label: 'Apr 13', pct: 68, mwh: '4,390 MWh' },
      { label: 'Apr 14', pct: 48, mwh: '3,610 MWh' },
      { label: 'Apr 15', pct: 31, mwh: '2,780 MWh' },
      { label: 'Apr 17', pct: 19, mwh: '2,150 MWh' },
    ],
    news: [
      {
        date: 'Apr 17',
        title: 'Offshore turbine array reaches 98.6% availability',
        summary: 'Predictive pitch calibration added 410 MWh of clean yield over the 7-day window.',
      },
      {
        date: 'Apr 14',
        title: 'Solar irradiance telemetry updated to 5-second cadence',
        summary: 'Sub-minute ramp forecasting reduced spinning reserve requirements across Zone B.',
      },
    ],
  },
  Storage: {
    kpis: [
      { label: 'Stored', value: '284', unit: 'MWh', delta: '94% SoC' },
      { label: 'Discharge Rate', value: '162', unit: 'MW', delta: 'Nominal' },
      { label: 'Cycle Health', value: '99.1', unit: '%', delta: '412 cycles' },
      { label: 'Arbitrage Rev', value: '$14.2K', delta: '+13.5%' },
    ],
    payout: '$4,890.00',
    bars: [
      { label: 'Apr 12', pct: 78, mwh: '296 MWh' },
      { label: 'Apr 13', pct: 64, mwh: '284 MWh' },
      { label: 'Apr 14', pct: 45, mwh: '240 MWh' },
      { label: 'Apr 15', pct: 29, mwh: '198 MWh' },
      { label: 'Apr 17', pct: 16, mwh: '162 MWh' },
    ],
    news: [
      {
        date: 'Apr 16',
        title: 'Thermal balancing active at Battery Hub North',
        summary: 'Cell temperature variance held within 1.1 °C through peak evening discharge.',
      },
      {
        date: 'Apr 13',
        title: 'Frequency containment bidding automated',
        summary: 'Sub-second synthetic inertia cleared 100% of regional grid stability auctions.',
      },
    ],
  },
  Transmission: {
    kpis: [
      { label: 'Peak Load', value: '1,140', unit: 'MW', delta: '88% Cap' },
      { label: 'Line Loss', value: '1.82', unit: '%', delta: '-0.34%' },
      { label: 'Active Nodes', value: '428', delta: 'All synced' },
      { label: 'Routing Latency', value: '14', unit: 'ms', delta: 'Optimal' },
    ],
    payout: '$5,343.00',
    bars: [
      { label: 'Apr 12', pct: 84, mwh: '1,140 MW' },
      { label: 'Apr 13', pct: 61, mwh: '980 MW' },
      { label: 'Apr 14', pct: 41, mwh: '845 MW' },
      { label: 'Apr 15', pct: 26, mwh: '710 MW' },
      { label: 'Apr 17', pct: 15, mwh: '620 MW' },
    ],
    news: [
      {
        date: 'Apr 17',
        title: 'Dynamic line rating unlocked +85 MW corridor headroom',
        summary: 'Ambient wind cooling sensors safely expanded transfer limits on Trunk 04.',
      },
      {
        date: 'Apr 12',
        title: 'Zero-congestion handoff verified across Substation 11',
        summary: 'Autonomous load-shift rerouted surplus solar directly to industrial microgrids.',
      },
    ],
  },
  Settings: {
    kpis: [
      { label: 'Dispatch Mode', value: 'Auto', delta: 'Real-time' },
      { label: 'Reserve Floor', value: '18', unit: '%', delta: 'Protected' },
      { label: 'Settlement', value: 'Daily', delta: 'ACH / Wire' },
      { label: 'API Keys', value: '4', delta: 'Active' },
    ],
    payout: '$5,343.00',
    bars: [
      { label: 'Apr 12', pct: 86, mwh: '99.98%' },
      { label: 'Apr 13', pct: 58, mwh: '99.95%' },
      { label: 'Apr 14', pct: 36, mwh: '99.91%' },
      { label: 'Apr 15', pct: 24, mwh: '99.89%' },
      { label: 'Apr 17', pct: 14, mwh: '99.84%' },
    ],
    news: [
      {
        date: 'Apr 16',
        title: 'ISO-27001 telemetry audit passed with zero findings',
        summary: 'End-to-end signed control frames verified across all 428 substation endpoints.',
      },
      {
        date: 'Apr 12',
        title: 'Automated carbon credit ledger sync enabled',
        summary: 'Verified hourly MWh certificates settle directly into treasury accounts.',
      },
    ],
  },
};

const OPPORTUNITIES = [
  { id: 'wind', name: 'Wind Park', capacity: '12.5 MW', region: 'North Ridge', icon: Wind },
  { id: 'solar', name: 'Solar Park', capacity: '24.0 MW', region: 'Helios Basin', icon: Sun },
  { id: 'hydro', name: 'Hydro Unit', capacity: '18.0 MW', region: 'Fjord Weir', icon: Waves },
  { id: 'battery', name: 'Battery Hub', capacity: '40.0 MWh', region: 'East Vault', icon: Cpu },
] as const;

const SIDEBAR_ITEMS: { key: NavTab; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'Dashboard', icon: LayoutDashboard },
  { key: 'Generation', icon: Zap },
  { key: 'Storage', icon: BatteryCharging },
  { key: 'Transmission', icon: Waypoints },
  { key: 'Settings', icon: Settings },
];

export interface DashboardCardProps {
  cardRef: React.RefObject<HTMLDivElement | null>;
}

export function DashboardCard({ cardRef }: DashboardCardProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('Dashboard');
  const [payoutRequested, setPayoutRequested] = useState(false);
  const [selectedBar, setSelectedBar] = useState<number>(0);
  const [allocatedIds, setAllocatedIds] = useState<string[]>(['wind', 'battery']);

  const data = TAB_DATA[activeTab];

  const toggleOpportunity = (id: string) => {
    setAllocatedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div ref={cardRef} className="ag-dash-card max-h-[calc(100vh-88px)] overflow-y-auto">
      <div className="flex flex-col min-[821px]:flex-row">
        {/* Left Sidebar — hidden on portrait/narrow (<= 820px) */}
        <aside className="hidden min-[821px]:flex w-[216px] shrink-0 flex-col justify-between border-r border-white/[0.06] bg-[#110e0c] p-5">
          <div>
            <div className="flex items-center gap-2.5 px-2.5 pb-6">
              <AmbrelLogoMark className="h-[18px] w-[22px]" />
              <span className="text-[14px] font-medium tracking-[-0.015em] text-[#f5f4f7]">
                Ambrel Grid
              </span>
            </div>

            <nav className="space-y-1" aria-label="Dashboard navigation">
              {SIDEBAR_ITEMS.map(({ key, icon: Icon }) => {
                const isActive = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setActiveTab(key);
                      setSelectedBar(0);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-[#0e0904] shadow-[0_6px_20px_rgba(231,189,100,0.22)]'
                        : 'text-[#f5f4f7]/62 hover:bg-white/[0.04] hover:text-[#f5f4f7]'
                    }`}
                    style={
                      isActive
                        ? {
                            background:
                              'linear-gradient(110deg, #f7e6c4 0%, #e7bd64 52%, #c8913f 100%)',
                          }
                        : undefined
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{key}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-[#171310] p-3.5">
            <div className="text-[11px] font-medium text-[#f5f4f7]/50">Grid Frequency</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-[16px] font-medium tabular-nums text-[#f7e6c4]">50.00 Hz</span>
              <span className="text-[11px] text-[#e7bd64]/80">Nominal</span>
            </div>
          </div>
        </aside>

        {/* Main Dashboard Workspace */}
        <div className="flex-1 min-w-0 p-4 sm:p-5 min-[821px]:p-6 space-y-4">
          {/* Header Row with Status Chips (chips hidden on <= 820px portrait) */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <h3 className="text-[18px] sm:text-[20px] font-normal tracking-[-0.02em] text-[#f5f4f7] truncate">
                {activeTab} Overview
              </h3>
              <div className="hidden min-[821px]:flex items-center gap-2">
                <span className="inline-flex items-center rounded-full border border-[#e7bd64]/30 bg-[#e7bd64]/12 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#f7e6c4]">
                  97%
                </span>
                <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-[#f5f4f7]/80">
                  Operations
                </span>
              </div>
            </div>

            <div className="text-[12px] text-[#f5f4f7]/48 whitespace-nowrap tabular-nums">
              Apr 12 – Apr 17
            </div>
          </div>

          {/* KPI Row: 2 cols on mobile, 4 cols on tablet (600-820px) and desktop */}
          <div className="grid grid-cols-2 min-[600px]:grid-cols-4 gap-2.5 sm:gap-3">
            {data.kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-white/[0.06] bg-[#1a1613] px-3.5 py-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#f5f4f7]/52 truncate">
                    {kpi.label}
                  </span>
                  <span className="text-[10.5px] font-medium text-[#e7bd64]/85 whitespace-nowrap">
                    {kpi.delta}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-[18px] sm:text-[21px] font-normal tracking-[-0.02em] tabular-nums text-[#f5f4f7]">
                    {kpi.value}
                  </span>
                  {kpi.unit && (
                    <span className="text-[11px] font-medium text-[#f5f4f7]/50">{kpi.unit}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Upcoming Payout Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7bd64]/18 bg-gradient-to-r from-[#1e1812] via-[#1a1511] to-[#171310] px-4 py-3">
            <div className="flex items-baseline gap-3">
              <span className="text-[12px] font-medium text-[#f5f4f7]/60">Upcoming Payout</span>
              <span className="text-[18px] sm:text-[20px] font-medium tracking-[-0.02em] tabular-nums text-[#f7e6c4]">
                {data.payout}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPayoutRequested((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                payoutRequested
                  ? 'bg-[#e7bd64]/20 text-[#f7e6c4] border border-[#e7bd64]/40'
                  : 'bg-[#f5f4f7] text-[#0e0904] hover:bg-[#f7e6c4]'
              }`}
            >
              {payoutRequested ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Payout Queued</span>
                </>
              ) : (
                <>
                  <span>Request Payment</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          {/* Middle Row: Output 3D Bar Chart + Latest News */}
          <div className="grid grid-cols-1 min-[821px]:grid-cols-12 gap-3">
            {/* Output Card with 5 descending gold 3D bars (86/58/36/24/14 %) */}
            <div className="min-[821px]:col-span-7 rounded-xl border border-white/[0.06] bg-[#1a1613] p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <div className="text-[13px] font-medium text-[#f5f4f7]">Output</div>
                  <div className="text-[11px] text-[#f5f4f7]/48">
                    {data.bars[selectedBar]?.label}:{' '}
                    <span className="text-[#f7e6c4] tabular-nums">
                      {data.bars[selectedBar]?.mwh} ({data.bars[selectedBar]?.pct}%)
                    </span>
                  </div>
                </div>
                <span className="text-[11px] tabular-nums text-[#f5f4f7]/45">Apr 12–17</span>
              </div>

              <div className="relative h-[138px] sm:h-[156px] flex items-end gap-3 pt-4 px-2">
                {/* Subtle horizontal grid hairlines */}
                <div className="pointer-events-none absolute inset-x-0 top-4 bottom-6 flex flex-col justify-between">
                  <div className="border-t border-white/[0.04]" />
                  <div className="border-t border-white/[0.04]" />
                  <div className="border-t border-white/[0.05]" />
                </div>

                {data.bars.map((bar, idx) => {
                  const isSel = selectedBar === idx;
                  return (
                    <button
                      key={bar.label}
                      type="button"
                      onClick={() => setSelectedBar(idx)}
                      onMouseEnter={() => setSelectedBar(idx)}
                      className="ag-bar3d-wrap group cursor-pointer focus:outline-none"
                      aria-label={`${bar.label}: ${bar.pct}% output (${bar.mwh})`}
                    >
                      <div className="relative z-10 w-full flex flex-col items-center justify-end h-[112px] sm:h-[126px]">
                        <span
                          className={`mb-2 text-[10px] tabular-nums transition-opacity ${
                            isSel ? 'text-[#f7e6c4] opacity-100' : 'text-[#f5f4f7]/45 opacity-75'
                          }`}
                        >
                          {bar.pct}%
                        </span>
                        <div
                          className="ag-bar3d"
                          style={{
                            height: `${Math.max(bar.pct, 12)}%`,
                            filter: isSel ? 'brightness(1.16)' : 'brightness(0.92)',
                            transform: isSel ? 'translateY(-2px)' : 'none',
                          }}
                        />
                      </div>
                      <span
                        className={`mt-2 text-[10.5px] tabular-nums transition-colors ${
                          isSel ? 'text-[#f7e6c4]' : 'text-[#f5f4f7]/48'
                        }`}
                      >
                        {bar.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Latest News Card (2 items) */}
            <div className="min-[821px]:col-span-5 rounded-xl border border-white/[0.06] bg-[#1a1613] p-4 flex flex-col justify-between">
              <div className="text-[13px] font-medium text-[#f5f4f7] mb-3">Latest News</div>
              <div className="space-y-3 flex-1 flex flex-col justify-center">
                {data.news.map((item, idx) => (
                  <div
                    key={item.title}
                    className={idx > 0 ? 'pt-3 border-t border-white/[0.06]' : ''}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-[#f5f4f7] leading-snug">
                        {item.title}
                      </span>
                      <span className="text-[10.5px] tabular-nums text-[#e7bd64]/75 shrink-0">
                        {item.date}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-[#f5f4f7]/56">
                      {item.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Renewable Opportunities: 2 cols on mobile, 4 cols on tablet (600-820px) and desktop */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-medium text-[#f5f4f7]/72">
                Renewable Opportunities
              </span>
              <span className="text-[11px] text-[#f5f4f7]/45 tabular-nums">
                {allocatedIds.length} of {OPPORTUNITIES.length} active
              </span>
            </div>
            <div className="grid grid-cols-2 min-[600px]:grid-cols-4 gap-2.5 sm:gap-3">
              {OPPORTUNITIES.map((tile) => {
                const Icon = tile.icon;
                const active = allocatedIds.includes(tile.id);
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => toggleOpportunity(tile.id)}
                    className={`group text-left rounded-xl border p-3 transition-all cursor-pointer ${
                      active
                        ? 'border-[#e7bd64]/35 bg-[#211a12]'
                        : 'border-white/[0.06] bg-[#1a1613] hover:border-[#e7bd64]/22'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg ${
                          active
                            ? 'bg-[#e7bd64]/20 text-[#f7e6c4]'
                            : 'bg-white/[0.04] text-[#f5f4f7]/60'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span
                        className={`text-[10px] font-medium ${
                          active ? 'text-[#e7bd64]' : 'text-[#f5f4f7]/40'
                        }`}
                      >
                        {active ? 'Active' : 'Add'}
                      </span>
                    </div>
                    <div className="mt-2.5 text-[12.5px] font-medium text-[#f5f4f7] truncate">
                      {tile.name}
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-1">
                      <span className="text-[13px] font-medium tabular-nums text-[#f7e6c4]">
                        {tile.capacity}
                      </span>
                      <span className="text-[10px] text-[#f5f4f7]/42 truncate">{tile.region}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
