import type { Bi } from '@/engine/types';

/** Texts to start from. Both languages say the same thing with the same signs. */
export const EXAMPLES: readonly { id: string; name: Bi; text: Bi }[] = [
  {
    id: 'flow',
    name: { ar: 'مسار طلب', en: 'A request' },
    text: {
      ar: `# طلب إجازة
تقديم الطلب -> مراجعة المدير -> هل الرصيد كافٍ؟
هل الرصيد كافٍ؟ -> اعتماد الطلب [منجز] : نعم
هل الرصيد كافٍ؟ -> تعديل الأيام : لا
مراجعة المدير <~ تعديل الأيام
اعتماد الطلب -> إشعار الموظف`,
      en: `# Leave request
Send the request -> Manager reviews -> Enough days left?
Enough days left? -> Approve [done] : yes
Enough days left? -> Change the dates : no
Manager reviews <~ Change the dates
Approve -> Tell the employee`,
    },
  },
  {
    id: 'lanes',
    name: { ar: 'أقسام', en: 'Teams' },
    text: {
      ar: `# إطلاق المنتج
التصميم:
  رسم الواجهات -> تجربة المستخدمين
التطوير:
  بناء النسخة الأولى [قيد العمل] -> الاختبار
تجربة المستخدمين -> بناء النسخة الأولى`,
      en: `# Product launch
Design:
  Draw the screens -> Try with users
Development:
  Build the first version [in progress] -> Test
Try with users -> Build the first version`,
    },
  },
  {
    id: 'mind',
    name: { ar: 'خريطة ذهنية', en: 'Mind map' },
    text: {
      ar: `رحلة العائلة
  المكان
    البحر
    الجبل
  الميزانية
    السكن
    التنقل
  الموعد`,
      en: `Family trip
  Place
    The sea
    The mountains
  Budget
    Lodging
    Transport
  Date`,
    },
  },
];

/** The signs, in the order somebody needs them. */
export const SIGNS: readonly { sign: Bi; what: Bi }[] = [
  { sign: { ar: 'الطلب -> الاعتماد', en: 'Request -> Approval' }, what: { ar: 'سهم بين خطوتين، وكلمة «ثم» تؤدي الغرض نفسه', en: 'An arrow between two steps. The word “then” works too' } },
  { sign: { ar: 'الطلب -> الاعتماد : بعد المراجعة', en: 'Request -> Approval : after review' }, what: { ar: 'كلام على السهم', en: 'Words on the arrow' } },
  { sign: { ar: 'هل اكتمل؟', en: 'Is it complete?' }, what: { ar: 'السؤال يصير معيّنًا', en: 'A question becomes a diamond' } },
  { sign: { ar: 'الطلب <~ الاعتماد', en: 'Request <~ Approval' }, what: { ar: 'سهم رجوع متقطع', en: 'A dashed arrow back' } },
  { sign: { ar: 'الشراء [قيد العمل]', en: 'Purchase [in progress]' }, what: { ar: 'حالة الخطوة ولونها', en: 'Status and colour of a step' } },
  { sign: { ar: 'المشتريات:', en: 'Purchasing:' }, what: { ar: 'مسار لقسم، وتحته خطواته بمسافة في أول السطر', en: 'A lane. Its steps follow, indented' } },
  { sign: { ar: '# مسار الشراء', en: '# How we buy' }, what: { ar: 'عنوان المخطط', en: 'Title of the diagram' } },
  { sign: { ar: 'الطلب | Request', en: 'Request | الطلب' }, what: { ar: 'النص باللغتين', en: 'Text in both languages' } },
];
