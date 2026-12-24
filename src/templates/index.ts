import { myTurn } from '@/components/turns';
import { loadFonts } from '@/engine/text';
import type { FontKey, Scene } from '@/engine/types';
import type { Template } from './types';

/** The template gallery: names here, drawings in their own files, loaded one by one. */

export type { Template, TemplateCategory } from './types';

/** Boxes are sized by their text, so the fonts have to be there first: the everyday ones and those named here. */
const load = (content: () => Promise<{ build(): Scene }>, fonts: readonly FontKey[] = []) => async () => {
  const [{ build }] = await Promise.all([content(), loadFonts(fonts)]);
  // Measuring takes a while on a phone, and a gallery asks for many drawings at once.
  await myTurn();
  return build();
};

export const TEMPLATES: Template[] = [
  {
    id: 'workflow',
    name: { ar: 'خريطة سير العمل', en: 'Workflow map' },
    description: { ar: 'رحلة كتاب من الفكرة إلى القارئ: مسارات وحالات وإرجاعات وجدول زمني.', en: 'A book on its way from idea to reader: lanes, statuses, returns and a timeline.' },
    category: 'projects',
    build: load(() => import('./content/workflow')),
  },
  {
    id: 'kanban',
    name: { ar: 'لوحة المهام', en: 'Task board' },
    description: { ar: 'أربعة أعمدة من الفكرة إلى الإنجاز، ومعها قواعد بسيطة لكل عمود.', en: 'Four columns from idea to done, with a simple rule for each.' },
    category: 'projects',
    build: load(() => import('./content/kanban')),
  },
  {
    id: 'timeline',
    name: { ar: 'الجدول الزمني للمشروع', en: 'Project timeline' },
    description: { ar: 'اثنا عشر أسبوعًا بأشرطة ملوّنة حسب الحالة وخط يبيّن أين نحن اليوم.', en: 'Twelve weeks as bars coloured by status, with a line for today.' },
    category: 'projects',
    build: load(() => import('./content/timeline')),
  },
  {
    id: 'orgchart',
    name: { ar: 'الهيكل التنظيمي', en: 'Organisation chart' },
    description: { ar: 'إدارة وأقسام وفرق في شجرة واحدة واضحة.', en: 'Management, departments and teams in one clear tree.' },
    category: 'projects',
    build: load(() => import('./content/orgchart')),
  },
  {
    id: 'minutes',
    name: { ar: 'محضر اجتماع', en: 'Meeting minutes' },
    description: { ar: 'جدول أعمال وقرارات ومهام بأصحابها ومواعيدها.', en: 'Agenda, decisions and tasks with owners and dates.' },
    category: 'projects',
    build: load(() => import('./content/minutes')),
  },
  {
    id: 'retro',
    name: { ar: 'مراجعة الفريق', en: 'Team retrospective' },
    description: { ar: 'ما نجح وما تعثّر وما سنجرّبه، مع تصويت بالنقاط.', en: 'What worked, what got stuck and what to try, with dot votes.' },
    category: 'projects',
    build: load(() => import('./content/retro')),
  },
  {
    id: 'week',
    name: { ar: 'خطة الأسبوع', en: 'Weekly plan' },
    description: { ar: 'أهم ثلاثة أمور، وأيام الأسبوع، ومتابعة العادات.', en: 'Three priorities, the days of the week and a habit tracker.' },
    category: 'planning',
    build: load(() => import('./content/week')),
  },
  {
    id: 'eisenhower',
    name: { ar: 'مصفوفة الأولويات', en: 'Priority matrix' },
    description: { ar: 'مصفوفة أيزنهاور: المهم والعاجل في أربعة مربعات.', en: 'The Eisenhower matrix: important and urgent in four squares.' },
    category: 'planning',
    build: load(() => import('./content/eisenhower')),
  },
  {
    id: 'swot',
    name: { ar: 'التحليل الرباعي', en: 'SWOT analysis' },
    description: { ar: 'القوة والضعف والفرص والتهديدات مع أسئلة تساعد على البدء.', en: 'Strengths, weaknesses, opportunities and threats, with questions to start.' },
    category: 'planning',
    build: load(() => import('./content/swot')),
  },
  {
    id: 'canvas',
    name: { ar: 'نموذج العمل التجاري', en: 'Business model canvas' },
    description: { ar: 'المشروع كله في صفحة: القيمة والعملاء والتكاليف والإيراد.', en: 'A whole business on one page: value, customers, costs and revenue.' },
    category: 'planning',
    build: load(() => import('./content/canvas')),
  },
  {
    id: 'decision',
    name: { ar: 'شجرة القرار', en: 'Decision tree' },
    description: { ar: 'أسئلة بنعم أو لا توصلك إلى قرار واضح.', en: 'Yes or no questions that lead to a clear decision.' },
    category: 'planning',
    build: load(() => import('./content/decision')),
  },
  {
    id: 'lesson',
    name: { ar: 'خطة درس', en: 'Lesson plan' },
    description: { ar: 'أهداف وخطوات بأوقاتها ورسم جاهز للسبورة.', en: 'Goals, timed steps and a drawing for the blackboard.' },
    category: 'teaching',
    build: load(() => import('./content/lesson')),
  },
  {
    id: 'cornell',
    name: { ar: 'ملاحظات كورنيل', en: 'Cornell notes' },
    description: { ar: 'صفحة مسطّرة للأسئلة والملاحظات والخلاصة.', en: 'A lined page for questions, notes and a summary.' },
    category: 'teaching',
    build: load(() => import('./content/cornell'), ['pen']),
  },
  {
    id: 'calligraphy',
    name: { ar: 'كرّاسة الخط العربي', en: 'Arabic calligraphy practice' },
    description: { ar: 'سطور للتتبّع والكتابة بالقلم القصبي.', en: 'Lines to trace and write with the reed pen.' },
    category: 'teaching',
    build: load(() => import('./content/calligraphy')),
  },
  {
    id: 'mindmap',
    name: { ar: 'خريطة ذهنية', en: 'Mind map' },
    description: { ar: 'فكرة في الوسط وستة فروع ملوّنة حولها.', en: 'One idea in the middle with six coloured branches.' },
    category: 'ideas',
    build: load(() => import('./content/mindmap')),
  },
  {
    id: 'journey',
    name: { ar: 'رحلة المستخدم', en: 'User journey' },
    description: { ar: 'مراحل التجربة ومنحنى المشاعر والفرص في كل خطوة.', en: 'Stages, a curve of feelings and the opportunities in each step.' },
    category: 'ideas',
    build: load(() => import('./content/journey')),
  },
];

export const findTemplate = (id: string): Template | undefined => TEMPLATES.find((t) => t.id === id);
