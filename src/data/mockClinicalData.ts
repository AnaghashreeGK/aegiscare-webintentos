export interface InsurancePolicy {
  id: string;
  provider: string;
  planName: string;
  patientId: string;
  memberName: string;
  age: number;
  sumInsured: string;
  networkHospitals: string[];
  coveredProcedures: Record<
    string,
    { covered: boolean; copayPercent: number; preAuthRequired: boolean; baseEstimate: number }
  >;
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
  patientId: string;
  title: string;
  date: string;
  hospital: string;
  summary: string;
  category: 'CARDIAC' | 'RADIOLOGY' | 'LAB';
  sensitivity: 'HIGH' | 'STANDARD';
}

export const MOCK_POLICIES: InsurancePolicy[] = [
  {
    id: 'POL-STAR-8821',
    provider: 'Star Health Senior Citizen Red Carpet',
    planName: 'Senior Care Gold',
    patientId: 'PAT-RAMESH-68',
    memberName: 'Ramesh Rao',
    age: 68,
    sumInsured: '₹10,00,000',
    networkHospitals: [
      'Apollo Hospital Bannerghatta',
      'Manipal Hospital Old Airport Road',
      'Fortis Cunningham Road',
    ],
    coveredProcedures: {
      angioplasty: { covered: true, copayPercent: 10, preAuthRequired: true, baseEstimate: 185000 },
      cardiology_consult: { covered: true, copayPercent: 0, preAuthRequired: false, baseEstimate: 1200 },
      mri_scan: { covered: true, copayPercent: 15, preAuthRequired: false, baseEstimate: 8500 },
      orthopedic_consult: { covered: true, copayPercent: 10, preAuthRequired: false, baseEstimate: 1000 },
    },
  },
  {
    id: 'POL-HDFC-4490',
    provider: 'HDFC ERGO Optima Secure Corporate',
    planName: 'Family Floater Pro',
    patientId: 'PAT-ANANYA-34',
    memberName: 'Ananya Sharma',
    age: 34,
    sumInsured: '₹15,00,000',
    networkHospitals: [
      'Manipal Hospital Old Airport Road',
      'Fortis Cunningham Road',
      'Apollo Hospital Bannerghatta',
    ],
    coveredProcedures: {
      angioplasty: { covered: true, copayPercent: 0, preAuthRequired: true, baseEstimate: 185000 },
      cardiology_consult: { covered: true, copayPercent: 0, preAuthRequired: false, baseEstimate: 1200 },
      mri_scan: { covered: true, copayPercent: 0, preAuthRequired: false, baseEstimate: 8500 },
      orthopedic_consult: { covered: true, copayPercent: 0, preAuthRequired: false, baseEstimate: 1000 },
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
    doctor: 'Dr. Vikramaditya Sen',
    specialty: 'Cardiology',
    hospital: 'Fortis Cunningham Road',
    time: 'Today, 06:15 PM',
    fee: 1350,
    available: true,
  },
  {
    id: 'SLOT-104',
    doctor: 'Dr. Suresh Hegde',
    specialty: 'General Medicine',
    hospital: 'Apollo Hospital Bannerghatta',
    time: 'Today, 05:00 PM',
    fee: 800,
    available: true,
  },
  {
    id: 'SLOT-105',
    doctor: 'Dr. Kavitha Deshmukh',
    specialty: 'Orthopedics',
    hospital: 'Fortis Cunningham Road',
    time: 'Tomorrow, 10:00 AM',
    fee: 1100,
    available: true,
  },
  {
    id: 'SLOT-106',
    doctor: 'Dr. Rohan Menon',
    specialty: 'Radiology & Diagnostics',
    hospital: 'Manipal Hospital Old Airport Road',
    time: 'Tomorrow, 08:30 AM',
    fee: 950,
    available: true,
  },
];

export const MOCK_RECORDS: LabRecord[] = [
  {
    id: 'REC-ECG-2026',
    patientId: 'PAT-RAMESH-68',
    title: '12-Lead Resting ECG & Troponin-I Panel',
    date: '2026-11-24',
    hospital: 'Apollo Hospital Bannerghatta',
    summary: 'Mild ST-segment depression noted; cardiologist review advised.',
    category: 'CARDIAC',
    sensitivity: 'HIGH',
  },
  {
    id: 'REC-LIPID-2026',
    patientId: 'PAT-RAMESH-68',
    title: 'Comprehensive Lipid & HbA1c Profile',
    date: '2026-11-10',
    hospital: 'Apollo Hospital Bannerghatta',
    summary: 'LDL 138 mg/dL, HbA1c 6.4% — borderline glycemic control.',
    category: 'LAB',
    sensitivity: 'STANDARD',
  },
  {
    id: 'REC-ECHO-2026',
    patientId: 'PAT-RAMESH-68',
    title: '2D Transthoracic Echocardiogram',
    date: '2026-10-18',
    hospital: 'Manipal Hospital Old Airport Road',
    summary: 'LVEF 54%, mild concentric LVH, no pericardial effusion.',
    category: 'CARDIAC',
    sensitivity: 'HIGH',
  },
  {
    id: 'REC-MRI-ANANYA',
    patientId: 'PAT-ANANYA-34',
    title: 'Lumbar Spine MRI (3T Non-Contrast)',
    date: '2026-11-19',
    hospital: 'Manipal Hospital Old Airport Road',
    summary: 'Mild L4-L5 disc bulge without nerve root compression.',
    category: 'RADIOLOGY',
    sensitivity: 'HIGH',
  },
  {
    id: 'REC-CBC-ANANYA',
    patientId: 'PAT-ANANYA-34',
    title: 'Annual Preventive CBC & Thyroid Panel',
    date: '2026-11-02',
    hospital: 'Fortis Cunningham Road',
    summary: 'TSH 2.1 mIU/L, Hemoglobin 12.8 g/dL — within normal limits.',
    category: 'LAB',
    sensitivity: 'STANDARD',
  },
];

export function getPolicyByPatientId(patientId: string): InsurancePolicy {
  return MOCK_POLICIES.find((p) => p.patientId === patientId) || MOCK_POLICIES[0];
}
