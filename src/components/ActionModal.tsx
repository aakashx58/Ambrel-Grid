import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, ArrowRight } from 'lucide-react';
import { AmbrelLogoMark } from './Icons';

export type ModalMode = 'start' | 'demo' | null;

interface ActionModalProps {
  mode: ModalMode;
  onClose: () => void;
}

export function ActionModal({ mode, onClose }: ActionModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [org, setOrg] = useState('');
  const [capacity, setCapacity] = useState('50–250 MW');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setSubmitted(false);
    setError('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onClose]);

  if (!mode) return null;

  const isDemo = mode === 'demo';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    setError('');
    setSubmitted(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(14, 9, 4, 0.78)', backdropFilter: 'blur(12px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ambrel-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-[#e7bd64]/20 bg-[#151210] p-6 sm:p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-[#f5f4f7]/60 hover:bg-white/5 hover:text-[#f5f4f7] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5 mb-5">
          <AmbrelLogoMark className="h-5 w-6" />
          <span className="text-sm font-medium tracking-tight text-[#f5f4f7]">Ambrel Grid</span>
        </div>

        {submitted ? (
          <div className="py-4">
            <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#e7bd64]/15 text-[#e7bd64]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h3 id="ambrel-modal-title" className="text-xl font-normal tracking-tight text-[#f5f4f7]">
              {isDemo ? 'Demo request received' : 'Workspace provisioning started'}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#f5f4f7]/62">
              We have sent onboarding details to <span className="text-[#f7e6c4]">{email}</span> for{' '}
              {org.trim() || 'your energy network'} ({capacity}). Our grid engineering team will follow up shortly.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-full bg-[#f5f4f7] py-2.5 text-xs font-semibold uppercase tracking-[0.09em] text-[#0e0904] hover:bg-[#f7e6c4] transition-colors cursor-pointer"
            >
              Return to Ambrel Grid
            </button>
          </div>
        ) : (
          <>
            <h3 id="ambrel-modal-title" className="text-2xl font-normal tracking-tight text-[#f5f4f7]">
              {isDemo ? 'Request a Grid Demo' : 'Deploy on Ambrel Grid'}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#f5f4f7]/62">
              {isDemo
                ? 'Walk through real-time storage dispatch, routing topology, and automated load balancing with our engineers.'
                : 'Connect generation, storage, and transmission assets into one unified clean-energy control plane.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
              <div>
                <label className="block text-xs font-medium text-[#f5f4f7]/75 mb-1.5" htmlFor="ag-name">
                  Full Name
                </label>
                <input
                  id="ag-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Elena Vance"
                  className="w-full rounded-lg border border-white/10 bg-[#0e0904] px-3.5 py-2.5 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/30 focus:border-[#e7bd64] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#f5f4f7]/75 mb-1.5" htmlFor="ag-email">
                  Work Email
                </label>
                <input
                  id="ag-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="elena@nordicpower.energy"
                  className="w-full rounded-lg border border-white/10 bg-[#0e0904] px-3.5 py-2.5 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/30 focus:border-[#e7bd64] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#f5f4f7]/75 mb-1.5" htmlFor="ag-org">
                    Organization
                  </label>
                  <input
                    id="ag-org"
                    type="text"
                    value={org}
                    onChange={(e) => setOrg(e.target.value)}
                    placeholder="Nordic Power Co."
                    className="w-full rounded-lg border border-white/10 bg-[#0e0904] px-3.5 py-2.5 text-sm text-[#f5f4f7] placeholder:text-[#f5f4f7]/30 focus:border-[#e7bd64] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#f5f4f7]/75 mb-1.5" htmlFor="ag-cap">
                    Managed Capacity
                  </label>
                  <select
                    id="ag-cap"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0e0904] px-3 py-2.5 text-sm text-[#f5f4f7] focus:border-[#e7bd64] focus:outline-none"
                  >
                    <option value="Under 50 MW">Under 50 MW</option>
                    <option value="50–250 MW">50–250 MW</option>
                    <option value="250 MW – 1 GW">250 MW – 1 GW</option>
                    <option value="1 GW+ Utility">1 GW+ Utility</option>
                  </select>
                </div>
              </div>

              {error && <p className="text-xs text-[#f4a261]">{error}</p>}

              <button
                type="submit"
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#f5f4f7] py-2.5 text-xs font-semibold uppercase tracking-[0.09em] text-[#0e0904] hover:bg-[#f7e6c4] transition-colors cursor-pointer"
              >
                <span>{isDemo ? 'Schedule Demo' : 'Create Grid Account'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
