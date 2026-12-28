
import { RewardsConfig } from './types';

/** Platform brand shown when no tenant branding overrides it. */
export const BRAND_NAME = { en: 'Naiosh Academy', ar: 'أكاديمية نايوش' } as const;
export const getBrandName = (lang?: string): string => (lang === 'ar' ? BRAND_NAME.ar : BRAND_NAME.en);

/** Built-in demo accounts use this domain; they are never counted as real people. */
const DEMO_ACCOUNT_EMAIL_DOMAIN = '@naiosh.local';
export const isDemoAccount = (user?: { email?: string } | null): boolean =>
  Boolean(user?.email?.toLowerCase().endsWith(DEMO_ACCOUNT_EMAIL_DOMAIN));

export const BRAND_LOGO_PATH = '/beta-logo.png';

export const REWARDS_CONFIG: RewardsConfig = {
  dailyLogin: 10,
  lessonCompletion: 50,
  quizPass: 100,
  assignmentSubmission: 150,
  creditsPerCurrencyUnit: 3000,
  currencyCode: 'USD'
};

export const SERVICES = [
  { title: 'Corporate Training', titleAr: 'تدريب المؤسسات', desc: 'Upskill your workforce with tailored programs.', descAr: 'برامج مصممة لرفع مهارات فرق العمل.', icon: 'Building' },
  { title: 'K-12 Education', titleAr: 'التعليم المدرسي', desc: 'Comprehensive curriculum for schools.', descAr: 'مناهج متكاملة للمدارس.', icon: 'GraduationCap' },
  { title: 'Certification', titleAr: 'الشهادات', desc: 'Completion certificates for finished courses.', descAr: 'شهادات إتمام للدورات المنجزة.', icon: 'Award' },
  { title: 'Consulting', titleAr: 'الاستشارات', desc: 'Educational strategy and curriculum design.', descAr: 'استراتيجية تعليمية وتصميم مناهج.', icon: 'Briefcase' }
];
