export interface CompanyExperience {
  name: string;
  logo: string;
  relationship?: string;
}

// Selected career experience from Mark's résumé and LinkedIn profile.
// Relationships include employment, consulting, and project contributions.
export const companies: CompanyExperience[] = [
  { name: 'Microsoft', logo: '/brand/companies/microsoft.svg', relationship: 'Product & platform leadership' },
  { name: 'Xamarin', logo: '/brand/companies/xamarin.svg', relationship: 'Xamarin University leadership' },
  { name: 'ExxonMobil', logo: '/brand/companies/exxonmobil.png', relationship: 'Contract software development' },
  { name: 'Fidelity Investments', logo: '/brand/companies/fidelity.svg', relationship: 'Contract software development' },
  { name: 'Emerson', logo: '/brand/companies/emerson.png', relationship: 'OPC.NET project contributions' },
  { name: 'Schlumberger (now SLB)', logo: '/brand/companies/slb.svg', relationship: 'Contract software development' },
  { name: 'Verisign', logo: '/brand/companies/verisign.svg', relationship: 'Software architecture consulting' },
  { name: 'Wintellect (now Atmosera)', logo: '/brand/companies/atmosera.svg', relationship: 'Software architecture consulting' },
  { name: 'Bard / BD', logo: '/brand/companies/bard.png', relationship: 'EnCor medical-device software' },
  { name: 'AVAI Home Technology', logo: '/brand/companies/avai.png', relationship: 'Now Epic AV Automation' },
  { name: 'Woodward Governor', logo: '/brand/companies/woodward.png' },
  { name: 'Citadel', logo: '/brand/companies/citadel.svg' },
  { name: 'Root Communications', logo: '/brand/companies/root.svg' },
  { name: 'Micrografx', logo: '/brand/companies/micrografx.svg', relationship: 'Systems & graphics development' },
  { name: 'Berkeley Systems', logo: '/brand/companies/berkeley.png', relationship: 'After Dark consulting' },
];
