export interface InsurancePolicy {
  id: string;
  provider: string;
  planName: string;
  memberName: string;
  sumInsured: string;
  networkHospitals: string[];
  coveredProcedures: Record<string, { covered: boolean; copayPercent: number; preAuthRequired: boolean }>;
}

export interface DoctorSlot {
  id: string;
  doctor: string;
  specialty: string;
  hospital: string;
  time: string;
  fee: number;
  available: boolean;
}

export interface LabRecord {
  id: string;
  title: string;
  date: string;
  hospital: string;
  summary: string;
  sensitivity: 'HIGH' | 'STANDARD';
}

export const MOCK_POLICIES: InsurancePolicy[] = [
  {
    id: 'POL-STAR-8821',
    provider: 'Star Health Senior Citizen Red Carpet',
    planName: 'Senior Care Gold',
    memberName: 'Ramesh Rao (Age 68)',
    sumInsured: '₹10,00,000',
    networkHospitals: ['Apollo Hospital Bannerghatta', 'Manipal Hospital Old Airport Road', 'Fortis Cunningham Road'],
    coveredProcedures: {
      angioplasty: { covered: true, copayPercent: 10, preAuthRequired: true },
      cardiology_consult: { covered: true, copayPercent: 0, preAuthRequired: false },
      mri_scan: { covered: true, copayPercent: 15, preAuthRequired: false },
    },
  },
];

export const MOCK_SLOTS: DoctorSlot[] = [
  {
    id: 'SLOT-101',
    doctor: 'Dr. Arvind Kulkarni',
    specialty: 'Cardiology',
    hospital: 'Apollo Hospital Bannerghatta',
    time: 'Tomorrow, 09:30 AM',
    fee: 1200,
    available: true,
  },
  {
    id: 'SLOT-102',
    doctor: 'Dr. Meera Nair',
    specialty: 'Cardiology',
    hospital: 'Manipal Hospital Old Airport Road',
    time: 'Tomorrow, 11:15 AM',
    fee: 1500,
    available: true,
  },
  {
    id: 'SLOT-103',
    doctor: 'Dr. Suresh Hegde',
    specialty: 'General Medicine',
    hospital: 'Apollo Hospital Bannerghatta',
    time: 'Today, 05:00 PM',
    fee: 800,
    available: true,
  },
];

export const MOCK_RECORDS: LabRecord[] = [
  {
    id: 'REC-ECG-2026',
    title: '12-Lead Resting ECG & Troponin-I Panel',
    date: '2026-11-24',
    hospital: 'Apollo Hospital Bannerghatta',
    summary: 'Mild ST-segment depression noted; cardiologist review advised.',
    sensitivity: 'HIGH',
  },
  {
    id: 'REC-LIPID-2026',
    title: 'Comprehensive Lipid & HbA1c Profile',
    date: '2026-11-10',
    hospital: 'Apollo Hospital Bannerghatta',
    summary: 'LDL 138 mg/dL, HbA1c 6.4%.',
    sensitivity: 'STANDARD',
  },
];
