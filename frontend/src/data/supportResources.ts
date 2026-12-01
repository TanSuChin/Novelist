export interface SupportResource {
  name: string;
  category: 'abuse_victims' | 'crisis_suicide' | 'abusive_behaviour';
  purpose: string;
  phone: string;
  whatsapp?: string;
  hours: string;
  website: string;
}

export const MALAYSIA_RESOURCES: SupportResource[] = [
  {
    name: 'Talian Kasih (KPWKM / JKM)',
    category: 'abuse_victims',
    purpose: 'Official 24/7 Malaysian government helpline for domestic violence, abuse, welfare, and family crisis referrals.',
    phone: '15999',
    whatsapp: '019-261 5999',
    hours: '24 hours daily',
    website: 'https://www.kpwkm.gov.my',
  },
  {
    name: "Women's Aid Organisation (WAO)",
    category: 'abuse_victims',
    purpose: 'NGO providing crisis support, counselling, shelter, and advocacy for domestic violence survivors.',
    phone: '+603-3000 8858',
    whatsapp: '+6018-988 8058 (TINA)',
    hours: 'Hotline: 9:00 AM – 5:00 PM | TINA WhatsApp: 24 hours',
    website: 'https://wao.org.my',
  },
  {
    name: 'Royal Malaysia Police (PDRM)',
    category: 'abuse_victims',
    purpose: 'Immediate emergency response and official police reports for physical danger or threats.',
    phone: '999',
    hours: '24 hours daily (HQ Main Line: +603-2266 2222)',
    website: 'https://www.rmp.gov.my',
  },
  {
    name: 'Befrienders Malaysia (KL / Nationwide)',
    category: 'crisis_suicide',
    purpose: 'Free, confidential emotional support for individuals in distress, crisis, or experiencing suicidal thoughts.',
    phone: '+603-7627 2929',
    hours: '24 hours daily',
    website: 'https://www.befrienders.org.my',
  },
  {
    name: 'Ministry of Health Malaysia (HEAL Line 15555)',
    category: 'crisis_suicide',
    purpose: 'Mental health psychosocial support and crisis counselling operated by Ministry of Health Malaysia.',
    phone: '15555',
    hours: '8:00 AM – 12:00 AM daily',
    website: 'https://www.moh.gov.my',
  },
  {
    name: 'LPPKN / KPWKM Family & Behavioural Counselling',
    category: 'abusive_behaviour',
    purpose: 'Counselling, anger management, and family intervention services for individuals seeking help to stop abusive behaviour.',
    phone: '15999',
    hours: '24 hours referral via Talian Kasih',
    website: 'https://www.lppkn.gov.my',
  },
];

export const MALAYSIA_DOMESTIC_VIOLENCE_TREND = [
  { year: '2023', cases: 5507, source: 'PDRM / KPWKM' },
  { year: '2024', cases: 7116, source: 'PDRM / DOSM' },
  { year: '2025', cases: 7391, source: 'PDRM / KPWKM' },
  { year: '2026 (Jan–Aug)', cases: 5278, source: 'PDRM / KPWKM' },
];

export const GLOBAL_IPV_STATS = [
  { label: 'Lifetime IPV or Non-Partner Sexual Violence (Women 15+)', percentage: 31.6, source: 'WHO (2021/2024)' },
  { label: 'Lifetime Physical/Sexual IPV (Ever-partnered Women 15–49)', percentage: 26.0, source: 'WHO (2021)' },
];
