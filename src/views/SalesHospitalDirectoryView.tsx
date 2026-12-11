import React, { useState } from 'react';
import { Building2, Phone, MapPin, Stethoscope, Calendar, Search, Sparkles } from 'lucide-react';
import type { Hospital, Doctor } from '../types/hms';
import { formatTreatmentPriceRange, getTreatmentPriceRange } from '../utils/hmsLogic';

interface SalesHospitalDirectoryViewProps {
  role: 'admin' | 'sales' | 'front_desk';
  hospitals: Hospital[];
  doctors: Doctor[];
  onBookAppointment?: (prefill: { hospitalId: string; doctorName: string; department: string; patientMobile?: string }) => void;
  onManageHospitalTreatments?: (hospital: Hospital) => void;
  onEditDoctor?: (doctor: Doctor) => void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const SalesHospitalDirectoryView: React.FC<SalesHospitalDirectoryViewProps> = ({
  role,
  hospitals,
  doctors,
  onBookAppointment,
  onManageHospitalTreatments,
  onEditDoctor,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('all');

  const filteredHospitals = hospitals.filter((h) => {
    if (selectedHospitalId !== 'all' && h.id !== selectedHospitalId) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      h.name.toLowerCase().includes(q) ||
      h.address.toLowerCase().includes(q) ||
      h.phone.toLowerCase().includes(q) ||
      h.code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Hospital &amp; Doctor Directory</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {role === 'admin'
              ? 'Browse partner hospitals, departments, associated doctors, and treatment pricing.'
              : 'Browse partner hospitals, departments, associated doctors, and quick-book appointments.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative min-w-[240px] flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search hospitals or locations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <select
            value={selectedHospitalId}
            onChange={(e) => setSelectedHospitalId(e.target.value)}
            aria-label="Filter by hospital"
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="all">All Hospitals ({hospitals.length})</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredHospitals.length === 0 ? (
          <div className="col-span-full py-12 text-center bg-white rounded-xl border border-slate-200 text-slate-500 text-sm">
            No partner hospitals found matching your search.
          </div>
        ) : (
          filteredHospitals.map((hospital) => {
            const hospDoctors = doctors.filter((d) => d.hospitalId === hospital.id);
            const hospTreatments = hospital.treatments || [];

            return (
              <div
                key={hospital.id}
                className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col"
              >
                <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3 bg-slate-50/50">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-bold shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">{hospital.name}</h3>
                      <p className="text-xs text-slate-500 font-mono">Code: {hospital.code}</p>
                    </div>
                  </div>
                  {role === 'admin' && onManageHospitalTreatments && (
                    <button
                      type="button"
                      onClick={() => onManageHospitalTreatments(hospital)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      Manage Treatments
                    </button>
                  )}
                </div>

                <div className="p-5 flex-1 space-y-4">
                  <div className="space-y-2 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>{hospital.address || 'Address not specified'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="font-mono">{hospital.phone || 'Phone not specified'}</span>
                    </div>
                  </div>

                  {/* Doctors List */}
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
                      Doctors ({hospDoctors.length})
                    </h4>
                    {hospDoctors.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No doctors assigned yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {hospDoctors.map((doc) => (
                          <div
                            key={doc.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{doc.name}</div>
                              <div className="text-slate-500 truncate">
                                {doc.department} {doc.specialization ? `· ${doc.specialization}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {role !== 'admin' && onBookAppointment && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onBookAppointment({
                                      hospitalId: hospital.id,
                                      doctorName: doc.name,
                                      department: doc.department || 'General Medicine',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                  Book
                                </button>
                              )}
                              {role === 'admin' && onEditDoctor && (
                                <button
                                  type="button"
                                  onClick={() => onEditDoctor(doc)}
                                  className="px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Treatments List */}
                  {hospTreatments.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Procedures &amp; Treatments ({hospTreatments.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {hospTreatments.map((t) => {
                          const range = getTreatmentPriceRange(t);
                          return (
                            <span
                              key={t.id}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-violet-50 text-violet-800 border border-violet-100 text-[11px] font-medium tabular-nums"
                            >
                              <span>{t.name}</span>
                              {range && (
                                <span className="font-semibold text-emerald-700">
                                  ({formatTreatmentPriceRange(range)})
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
