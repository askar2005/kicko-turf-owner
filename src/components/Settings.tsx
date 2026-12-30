import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Mail, Phone, FileText, ShieldCheck, Settings as SettingsIcon } from 'lucide-react';
import BogoOfferManager from './BogoOfferManager';
import { BRAND_NAME } from '../lib/turfConfig';

export default function Settings() {
    const navigate = useNavigate();
    const [profile, setProfile] = useState<any>(null);

    useEffect(() => {
        const profileStr = localStorage.getItem("kicko_admin_profile");
        if (profileStr) {
            const parsed = JSON.parse(profileStr);
            setProfile(parsed);
        }
    }, []);

    if (!profile) return null;

    return (
        <div className="min-h-screen bg-gradient-to-br from-rose-50 via-teal-50 to-indigo-50 font-sans">
            <header className="bg-white/60 backdrop-blur-md border-b border-white/60 shadow-sm sticky top-0 z-10 p-2">
                <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
                    <button
                        onClick={() => navigate('/admin')}
                        className="flex items-center gap-2 text-slate-600 hover:text-teal-600 px-2 py-2 rounded-full transition-all text-sm font-medium"
                    >
                        <ChevronLeft className="w-5 h-5" />
                        <span>Back to Dashboard</span>
                    </button>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-6 py-8 space-y-6">
                <div className="flex items-center gap-3 mb-6">
                    <div className="h-12 w-12 flex items-center justify-center rounded-xl bg-teal-100 text-teal-600 shadow-sm">
                        <SettingsIcon className="w-6 h-6" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-serif font-bold text-slate-800">Settings & Profile</h1>
                        <p className="text-sm text-slate-500">Manage your account details and review policies</p>
                    </div>
                </div>

                {/* BOGO Offers Section */}
                <BogoOfferManager />

                {/* Profile Details */}
                <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8">
                    <h2 className="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-6">Owner Profile</h2>

                    <div className="flex items-center gap-4 mb-8">
                        <div className="h-16 w-16 bg-teal-500 rounded-2xl flex items-center justify-center text-white text-2xl font-bold shadow-md">
                            {profile.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                            <p className="text-lg font-bold text-slate-800">{profile.name}</p>
                            <p className="text-sm text-slate-500 font-medium">{profile.role || 'Turf Owner'}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex items-center gap-3">
                            <Mail className="text-slate-400 w-5 h-5" />
                            <div>
                                <p className="text-[10px] uppercase font-bold text-slate-400">Email Address</p>
                                <p className="text-sm font-semibold text-slate-700">{profile.email}</p>
                            </div>
                        </div>
                        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex items-center gap-3">
                            <Phone className="text-slate-400 w-5 h-5" />
                            <div>
                                <p className="text-[10px] uppercase font-bold text-slate-400">Mobile Number</p>
                                <p className="text-sm font-semibold text-slate-700">{profile.mobile || 'Not provided'}</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Policies */}
                <div className="bg-white/80 backdrop-blur-md rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-white/60 p-6 md:p-8">
                    <h2 className="text-[11px] uppercase tracking-wider font-bold text-slate-400 mb-6">Platform Policies</h2>

                    <div className="space-y-3">
                        <details className="group bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">
                            <summary className="flex items-center p-4 font-semibold text-slate-700 list-none">
                                <FileText className="w-5 h-5 text-teal-500 mr-3" />
                                Turf Listing Guidelines
                            </summary>
                            <div className="px-4 pb-4 pt-0 text-sm text-slate-600 leading-relaxed border-t border-slate-100 mt-2 pt-3">
                                As a turf owner, you must ensure that your turf availability is kept up to date. Any cancellations initiated by the owner may incur a penalty. You must provide clear images and accurate location details.
                            </div>
                        </details>

                        <details className="group bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">
                            <summary className="flex items-center p-4 font-semibold text-slate-700 list-none">
                                <ShieldCheck className="w-5 h-5 text-teal-500 mr-3" />
                                Platform Fee Policy
                            </summary>
                            <div className="px-4 pb-4 pt-0 text-sm text-slate-600 leading-relaxed border-t border-slate-100 mt-2 pt-3">
                                {BRAND_NAME} charges a flat ₹50 convenience fee to the customer per booking. There are no direct listing fees for owners. Payouts are settled to your linked bank account every 7 business days.
                            </div>
                        </details>
                    </div>
                </div>
            </main>
        </div>
    );
}
