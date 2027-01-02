import {
  LogOut,
  BarChart3,
  CalendarDays,
  IndianRupee,
  Users,
  Download,
  AlertCircle,
  Sliders,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
const AdminCharts = lazy(() => import('./AdminCharts'));
const AdminDatabase = lazy(() => import('./AdminDatabase'));
const BogoOfferManager = lazy(() => import('./BogoOfferManager'));
const TournamentManager = lazy(() => import('./TournamentManager'));
const SlotDiscountManager = lazy(() => import('./SlotDiscountManager'));

const SectionFallback = () => (
  <div className="h-32 rounded-3xl bg-white/60 border border-slate-100 animate-pulse" />
);
import { useNavigate } from 'react-router-dom';
import { ANT_TURF_ID, apiUrl, BRAND_NAME, getOwnerTurfPath } from '../lib/turfConfig';
import { getIstDateDaysAgo, getIstDateString, normalizeBookingDateIst } from '../lib/istTime';

interface AdminDashboardProps {
  onLogout: () => void;
}

export default function AdminDashboard({ onLogout }: AdminDashboardProps) {
  const [search, setSearch] = useState('');
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const navigate = useNavigate();

  const adminProfileStr = localStorage.getItem("kicko_admin_profile");
  const ownerProfile = (() => {
    if (adminProfileStr) {
      try {
        return JSON.parse(adminProfileStr);
      } catch { }
    }
    return null;
  })();
  const ownerId = ownerProfile?.id || '';

  const ownerName = (() => {
    if (adminProfileStr) {
      try {
        const profile = JSON.parse(adminProfileStr);
        return profile.name || "Owner";
      } catch { }
    }
    return "Owner";
  })();

  const [bookings, setBookings] = useState<any[]>([]);
  const [ownerTurfs, setOwnerTurfs] = useState<any[]>([]);

  useEffect(() => {
    const getAuthHeaders = () => {
      const profileStr = localStorage.getItem("kicko_admin_profile");
      if (profileStr) {
        try {
          const profile = JSON.parse(profileStr);
          if (profile && profile.token) {
            return { "Authorization": `Bearer ${profile.token}` };
          }
        } catch { }
      }
      return {};
    };

    const fetchDashboard = async () => {
      if (!ownerId) return;
      if (!ANT_TURF_ID) {
        if (import.meta.env.DEV) {
          console.error('[ANT Turf Config] Missing VITE_TURF_ID / VITE_ANT_TURF_ID.');
        }
        setLoadError(`${BRAND_NAME} is not configured.`);
        setLoadingBookings(false);
        return;
      }

      setLoadError(null);
      try {
        const res = await fetch(apiUrl(`/api/turfs/${encodeURIComponent(ANT_TURF_ID)}`), {
          headers: getAuthHeaders()
        });
        if (res.status === 401) {
          onLogout();
          return;
        }
        if (res.status === 403) {
          setLoadError(`This account is not authorized to manage ${BRAND_NAME}.`);
          setLoadingBookings(false);
          return;
        }
        if (res.status === 404) {
          setLoadError(`${BRAND_NAME} record was not found. Please verify the configured turf ID.`);
          setLoadingBookings(false);
          return;
        }
        if (res.status === 400) {
          setLoadError(`Invalid ${BRAND_NAME} ID configured.`);
          setLoadingBookings(false);
          return;
        }
        if (res.status >= 500) {
          setLoadError('Backend server error while loading turf details. Please try again shortly.');
          setLoadingBookings(false);
          return;
        }
        if (!res.ok) {
          throw new Error('Unable to connect to the server. Please try again.');
        }
        const turf = await res.json();

        if (turf.ownerId && turf.ownerId !== ownerId) {
          setOwnerTurfs([]);
          setBookings([]);
          const signedInEmail = ownerProfile?.email ? ` (${ownerProfile.email})` : '';
          setLoadError(`This account${signedInEmail} is not authorized to manage ${BRAND_NAME}. Please sign out and sign in with the authorized ${BRAND_NAME} owner account.`);
          setLoadingBookings(false);
          return;
        }

        setOwnerTurfs([turf]);

        let allBookings: any[] = [];
        const bRes = await fetch(apiUrl(`/api/bookings/turf/${encodeURIComponent(turf.id)}`), {
          headers: getAuthHeaders()
        });
        if (bRes.status === 401) {
          onLogout();
          return;
        }
        if (bRes.status === 403) {
          setLoadError(`This account is not authorized to manage ${BRAND_NAME}.`);
          setBookings([]);
          return;
        }
        if (!bRes.ok) {
          throw new Error('Unable to connect to the server. Please try again.');
        }

        const turfBookings = await bRes.json();

        let slotPricesMap: Record<string, any> = {};
        try {
          if (turf.slotPrices) {
            slotPricesMap = typeof turf.slotPrices === 'string' ? JSON.parse(turf.slotPrices) : turf.slotPrices;
          }
        } catch (e) {}

        for (const b of turfBookings) {
          const slotStr = `${b.startTime} - ${b.endTime}`;
          const isOffline = String(b.transactionMode || '').toUpperCase() === 'OFFLINE';
          const priceVal = slotPricesMap[slotStr];
          const slotPrice = isOffline && b.offlineAmount != null
            ? Number(b.offlineAmount)
            : (priceVal !== undefined ? parseFloat(String(priceVal)) : (turf.pricePerHour || turf.price || 1200));

          const displayName = isOffline
            ? (b.offlineCustomerName || b.user?.name || 'Offline Customer')
            : (b.user?.name || b.userId || 'Customer');
          const displayEmail = isOffline
            ? (b.offlineCustomerEmail || '')
            : (b.user?.email || '');
          const displayPhone = isOffline
            ? (b.offlineCustomerPhone || '')
            : (b.user?.phone || '');

          allBookings.push({
            id: b.id,
            date: b.date,
            turf: turf.name || BRAND_NAME,
            slot: slotStr,
            user: displayName,
            userName: displayName,
            userEmail: displayEmail,
            userPhone: displayPhone,
            transactionMode: isOffline ? 'OFFLINE' : 'ONLINE',
            paymentStatus: b.paymentStatus || (isOffline ? 'UNPAID' : 'PAID'),
            createdAt: b.createdAt || null,
            amount: slotPrice,
            status: b.status
          });
        }

        allBookings.sort((a, b) => {
          const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          if (createdA && createdB && createdA !== createdB) {
            return createdB - createdA;
          }
          const dateA = new Date(`${a.date}T${a.slot.split(' - ')[0]}:00`);
          const dateB = new Date(`${b.date}T${b.slot.split(' - ')[0]}:00`);
          return dateB.getTime() - dateA.getTime();
        });

        setBookings(allBookings);
      } catch (e: any) {
        console.error('[AdminDashboard] Error loading dashboard:', e);
        setLoadError(e?.message || 'Unable to connect to the server. Please try again.');
      } finally {
        setLoadingBookings(false);
      }
    };
    fetchDashboard();
  }, []);

  const filteredBookings = bookings.filter((b) => {
    const q = search.toLowerCase();
    return (
      String(b.user || '').toLowerCase().includes(q) ||
      String(b.userEmail || '').toLowerCase().includes(q) ||
      String(b.userPhone || '').toLowerCase().includes(q) ||
      String(b.transactionMode || '').toLowerCase().includes(q) ||
      String(b.id || '').toLowerCase().includes(q) ||
      String(b.slot || '').toLowerCase().includes(q) ||
      String(b.date || '').toLowerCase().includes(q)
    );
  });

  // Calculate stats in Asia/Kolkata (+05:30)
  const todayStr = getIstDateString();
  const sevenDaysAgoStr = getIstDateDaysAgo(7);

  let todayBookingsCount = 0;
  let todayRevenue = 0;
  let lastWeekBookingsCount = 0;

  bookings.forEach(b => {
    const bDateStr = normalizeBookingDateIst(b.date);
    if (bDateStr === todayStr) {
      todayBookingsCount++;
      // Only include collected online revenue; exclude uncollected offline reservations
      if (!(b.transactionMode === 'OFFLINE' && b.paymentStatus !== 'PAID')) {
        todayRevenue += Number(b.amount) || 0;
      }
    }
    if (bDateStr >= sevenDaysAgoStr && bDateStr <= todayStr) {
      lastWeekBookingsCount++;
    }
  });

  const activeTurf = ownerTurfs[0];
  const manageTurfPath = getOwnerTurfPath();

  return (
    <div className="min-h-screen bg-gradient-to-br from-rose-50 via-teal-50 to-indigo-50 font-sans">
      {/* HEADER */}
      <header className="bg-white/60 backdrop-blur-md border-b border-white/60 shadow-sm sticky top-0 z-10 p-1.5 sm:p-2">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 flex shrink-0 items-center justify-center rounded-xl bg-teal-100 shadow-sm border border-teal-50">
              <div className="h-5 w-5 bg-teal-500 rounded-md" />
            </div>
            <div>
              <h1 className="text-xl font-serif font-bold text-slate-800 leading-tight">
                {BRAND_NAME} Workspace
              </h1>
              <p className="text-[11px] text-slate-500 uppercase tracking-wider font-medium">
                {BRAND_NAME} Manager
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2 text-slate-700 hover:text-teal-600 hover:bg-teal-50 px-4 py-2 rounded-full transition-all text-sm font-medium border border-transparent hover:border-teal-100"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" className="lucide lucide-settings"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
              <span className="hidden sm:inline">Settings</span>
            </button>
            <button
              onClick={onLogout}
              className="flex items-center gap-2 text-rose-500 hover:text-rose-600 hover:bg-rose-50 px-4 py-2 rounded-full transition-all text-sm font-medium"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
        {loadError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl p-4 flex items-center gap-3 text-sm font-medium">
            <AlertCircle className="w-5 h-5 shrink-0 text-rose-500" />
            <span>{loadError}</span>
          </div>
        )}

        {/* TOP STATS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 sm:gap-5">
          <StatCard
            title="MY TURF"
            value={BRAND_NAME}
            subtitle={activeTurf?.status}
            icon={<BarChart3 className="w-6 h-6" />}
            color="emerald"
            onClick={() => activeTurf && navigate(manageTurfPath)}
          />
          <StatCard title="Today Bookings" value={loadingBookings ? '—' : loadError ? '!' : todayBookingsCount.toString()} icon={<CalendarDays className="w-6 h-6" />} color="blue" />
          <StatCard title="Today Revenue" value={loadingBookings ? '—' : loadError ? '!' : `₹${todayRevenue.toLocaleString()}`} icon={<IndianRupee className="w-6 h-6" />} color="rose" />
          <StatCard title="7-Day Bookings" value={loadingBookings ? '—' : loadError ? '!' : lastWeekBookingsCount.toString()} icon={<Users className="w-6 h-6" />} color="amber" />

          {/* MANAGE ANT TURF QUICK ACTION */}
          <button
            onClick={() => navigate(manageTurfPath)}
            disabled={!activeTurf}
            className="group relative overflow-hidden bg-teal-500 text-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.06)] p-6 flex flex-col justify-between hover:bg-teal-600 transition-all text-left border border-teal-400/50 hover:-translate-y-1 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none transition-transform group-hover:scale-110" />
            <div className="p-3 bg-white/20 text-white w-fit rounded-2xl mb-4 backdrop-blur-sm shadow-sm">
              <Sliders className="w-6 h-6" />
            </div>
            <div className="relative z-10">
              <p className="text-xs text-teal-100 font-medium uppercase tracking-wider mb-1">Quick Action</p>
              <p className="text-xl font-serif font-bold">Manage {BRAND_NAME}</p>
            </div>
          </button>
        </div>

        {/* OWNER WELCOME & TURF DETAILS */}
        {ownerTurfs.length > 0 && (
          <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8 animate-fade-in">
            <h2 className="text-3xl font-serif text-slate-800 font-bold mb-2">Welcome back, {ownerName}! 👋</h2>
            <p className="text-slate-500 mb-6 font-medium">Here's a quick look at {BRAND_NAME}.</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {ownerTurfs.map(turf => (
                <div
                  key={turf.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (turf.status === 'APPROVED') {
                      navigate(`/admin/turf/${turf.id}`);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (turf.status === 'APPROVED' && (e.key === 'Enter' || e.key === ' ')) {
                      navigate(`/admin/turf/${turf.id}`);
                    }
                  }}
                  className={`border border-slate-100 rounded-2xl p-5 bg-white shadow-sm flex items-start gap-4 transition-all ${turf.status === 'APPROVED'
                    ? 'hover:-translate-y-0.5 hover:shadow-md cursor-pointer'
                    : 'opacity-75 cursor-not-allowed'
                    }`}
                >
                  <div className="h-16 w-16 bg-teal-50 rounded-xl flex items-center justify-center shrink-0 border border-teal-100">
                    <span className="text-2xl">🏟️</span>
                  </div>
                  <div className="flex-1">
                    <h3 className="font-bold text-lg text-slate-800">{turf.name}</h3>
                    <p className="text-sm text-slate-500 mb-2">{turf.location}</p>
                    <div className="flex items-center gap-3">
                      <span className="bg-emerald-50 text-emerald-600 px-2 py-1 rounded text-xs font-bold border border-emerald-100 uppercase">{turf.status}</span>
                      <span className="text-sm font-bold text-slate-700">₹{turf.pricePerHour}/hr</span>
                    </div>
                    {turf.status === 'APPROVED' && (
                      <p className="mt-3 text-xs font-semibold text-teal-600">
                        Open slot manager to block or release approved slots.
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* BOOKINGS TABLE */}
        <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
            <div>
              <h2 className="text-xl font-serif text-slate-800 font-bold mb-1">Recent Approvals</h2>
              <p className="text-sm text-slate-500">Overview of today's upcoming turf reservations.</p>
            </div>

            <input
              placeholder="Search user or booking..."
              className="w-full sm:w-auto border border-slate-200 bg-white/50 px-4 py-2.5 rounded-2xl text-sm focus:ring-2 focus:ring-teal-200 outline-none transition-all shadow-sm"
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* ✅ LOADING HANDLED HERE */}
          {loadingBookings ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-8 bg-gray-200 rounded animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100/60 uppercase text-[11px] tracking-wider font-semibold">
                    <th className="py-3 px-2">Date</th>
                    <th className="py-3 px-2">Turf</th>
                    <th className="py-3 px-2">Slot</th>
                    <th className="py-3 px-2">User</th>
                    <th className="py-3 px-2">Email</th>
                    <th className="py-3 px-2">Mobile</th>
                    <th className="py-3 px-2">Amount</th>
                    <th className="py-3 px-2">Mode</th>
                    <th className="py-3 px-2">Status</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredBookings.map((b, i) => (
                    <tr key={b.id || i} className="border-b border-slate-50/50 hover:bg-slate-50/50 transition-colors last:border-none">
                      <td className="py-4 px-2 font-medium text-slate-700 whitespace-nowrap">{b.date}</td>
                      <td className="py-4 px-2 text-slate-600 whitespace-nowrap">{b.turf}</td>
                      <td className="py-4 px-2 text-slate-500 whitespace-nowrap">
                        <span className="bg-slate-100 text-slate-600 px-2 py-1 rounded-md text-xs font-mono">{b.slot}</span>
                      </td>
                      <td className="py-4 px-2 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-xs font-bold shrink-0">
                            {b.user.charAt(0)}
                          </div>
                          <span className="text-slate-700 font-medium">{b.user}</span>
                        </div>
                      </td>
                      <td className="py-4 px-2 whitespace-nowrap">
                        <span className={`text-xs font-medium ${b.userEmail ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                          {b.userEmail || 'Not provided'}
                        </span>
                      </td>
                      <td className="py-4 px-2 whitespace-nowrap">
                        <span className={`text-xs font-medium ${b.userPhone ? 'text-slate-700' : 'text-slate-400 italic'}`}>
                          {b.userPhone || 'Not provided'}
                        </span>
                      </td>
                      <td className="py-4 px-2 font-semibold text-slate-700 whitespace-nowrap">₹{b.amount}</td>
                      <td className="py-4 px-2 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${
                          b.transactionMode === 'OFFLINE'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-teal-50 text-teal-700 border-teal-200'
                        }`}>
                          {b.transactionMode === 'OFFLINE' ? 'OFFLINE' : 'ONLINE'}
                        </span>
                      </td>
                      <td className="py-4 px-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-600 text-[11px] font-bold tracking-wide uppercase border border-emerald-100">
                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!loadingBookings && (
            <div className="mt-6 flex justify-end">
              <button
                onClick={() => {
                  const escapeHtml = (val: unknown) =>
                    String(val ?? '')
                      .replace(/&/g, '&amp;')
                      .replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;')
                      .replace(/"/g, '&quot;')
                      .replace(/'/g, '&#39;');

                  const rowsHtml = filteredBookings.length > 0
                    ? filteredBookings
                        .map((b, idx) => `
                          <tr>
                            <td>${idx + 1}</td>
                            <td>${escapeHtml(b.date)}</td>
                            <td>${escapeHtml(b.turf || BRAND_NAME)}</td>
                            <td>${escapeHtml(b.slot)}</td>
                            <td>${escapeHtml(b.user)}</td>
                            <td>${escapeHtml(b.userEmail || 'Not provided')}</td>
                            <td>${escapeHtml(b.userPhone || 'Not provided')}</td>
                            <td style="text-align:right;font-weight:600;">&#8377;${Number(b.amount || 0).toLocaleString('en-IN')}</td>
                            <td style="text-align:center;">${escapeHtml(b.transactionMode || 'ONLINE')}</td>
                            <td style="text-align:center;">${escapeHtml(b.status)}</td>
                          </tr>
                        `)
                        .join('')
                    : `<tr><td colspan="10" style="text-align:center;padding:24px;color:#64748b;">No booking records found.</td></tr>`;

                  const html = `<!doctype html>
                    <html>
                      <head>
                        <meta charset="utf-8" />
                        <title>${escapeHtml(BRAND_NAME)} - Recent Approvals (${escapeHtml(todayStr)})</title>
                        <style>
                          body { font-family: Arial, sans-serif; padding: 24px; color: #0f172a; }
                          .header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 16px; border-bottom: 2px solid #0d9488; padding-bottom: 10px; }
                          h1 { margin: 0; font-size: 20px; color: #0f172a; }
                          .meta { font-size: 12px; color: #475569; }
                          table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 8px; }
                          th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
                          th { background: #f1f5f9; color: #334155; text-transform: uppercase; font-size: 10px; letter-spacing: 0.04em; }
                          tr:nth-child(even) td { background: #f8fafc; }
                          @media print {
                            @page { size: landscape; margin: 12mm; }
                            body { padding: 0; }
                          }
                        </style>
                      </head>
                      <body>
                        <div class="header">
                          <div>
                            <h1>${escapeHtml(BRAND_NAME)} — Recent Approvals</h1>
                            <div class="meta">Generated on ${escapeHtml(new Date().toLocaleString('en-IN'))} &bull; Total Records: ${filteredBookings.length}</div>
                          </div>
                        </div>
                        <table>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Date</th>
                              <th>Turf</th>
                              <th>Slot</th>
                              <th>User</th>
                              <th>Email</th>
                              <th>Mobile</th>
                              <th style="text-align:right;">Amount</th>
                              <th style="text-align:center;">Mode</th>
                              <th style="text-align:center;">Status</th>
                            </tr>
                          </thead>
                          <tbody>${rowsHtml}</tbody>
                        </table>
                      </body>
                    </html>`;

                  const printWindow = window.open('', '_blank', 'width=1100,height=700');
                  if (!printWindow) {
                    setLoadError('Please allow pop-ups in your browser to export PDF.');
                    return;
                  }
                  printWindow.document.open();
                  printWindow.document.write(html);
                  printWindow.document.close();
                  printWindow.focus();
                  setTimeout(() => {
                    printWindow.print();
                  }, 250);
                }}
                className="flex items-center gap-2 bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-800 px-5 py-2.5 rounded-full text-sm font-medium transition-all shadow-sm"
              >
                <Download className="w-4 h-4" />
                Export PDF
              </button>
            </div>
          )}
        </div>

        {/* TOURNAMENT MANAGEMENT */}
        <Suspense fallback={<SectionFallback />}>
          <TournamentManager />
        </Suspense>

        {/* BOGO OFFER MANAGER */}
        <Suspense fallback={<SectionFallback />}>
          <BogoOfferManager />
        </Suspense>

        {/* SLOT DISCOUNT MANAGER */}
        <Suspense fallback={<SectionFallback />}>
          <SlotDiscountManager />
        </Suspense>

        {/* ADMIN ANALYTICS */}
        <div className="bg-transparent mb-6">
          <div className="mb-4">
            <h2 className="text-xl font-serif font-bold text-slate-800">Turf Analytics</h2>
            <p className="text-sm text-slate-500">Real-time booking and revenue trends for {BRAND_NAME}.</p>
          </div>
          <Suspense fallback={<SectionFallback />}>
            <AdminCharts bookings={bookings} />
          </Suspense>
        </div>

        {/* ADMIN DATABASE */}
        <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-serif font-bold text-slate-800">Database Records</h2>
            <p className="text-sm text-slate-500">Comprehensive view of all {BRAND_NAME} transactions and reservations.</p>
          </div>
          <Suspense fallback={<SectionFallback />}>
            <AdminDatabase bookings={bookings} />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
  color,
  onClick,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: JSX.Element;
  color: 'emerald' | 'blue' | 'rose' | 'amber';
  onClick?: () => void;
}) {
  const colors = {
    emerald: 'bg-emerald-50 text-emerald-500',
    blue: 'bg-blue-50 text-blue-500',
    rose: 'bg-rose-50 text-rose-500',
    amber: 'bg-amber-50 text-amber-500',
  };

  return (
    <div
      onClick={onClick}
      className={`bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 flex flex-col justify-between hover:-translate-y-1 transition-transform ${onClick ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <div className="flex items-start justify-between mb-4">
        <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${colors[color]}`}>
          {icon}
        </div>
        {subtitle && (
          <span className="bg-emerald-50 text-emerald-600 px-2 py-0.5 rounded-full text-[10px] font-bold border border-emerald-100 uppercase">
            {subtitle}
          </span>
        )}
      </div>
      <div>
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">{title}</p>
        <p className="text-2xl font-serif font-bold text-slate-800">{value}</p>
      </div>
    </div>
  );
}
