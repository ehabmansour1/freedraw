import { toast } from '@/components';
import { setLang } from '@/i18n';
import type { EditorEnv } from '../env';
import type { Editor } from '../store';
import { showBoardIn } from '../ui/shell/flip';
import { useShell } from '../ui/shell/state';
import { opensPanel } from './insert';
import type { Command } from './types';

/** The board as a whole: its name, its language, sharing and history. */

export const say = (env: EditorEnv, ar: string, en: string) => (env.lang === 'ar' ? ar : en);

/** Everything is saved while drawing. The answer to Ctrl+S is where it is safe now. */
async function saveNow(editor: Editor, env: EditorEnv) {
  try {
    await env.save?.();
  } catch {
    // The save state tells why; below it decides what to say.
  }
  const { save } = editor.getState();
  if (save === 'error' || save === 'offline') {
    toast(
      env.shareToken
        ? say(env, 'محفوظ على هذا الجهاز، ولم يصل إلى هذه اللوحة المشتركة بعد', 'Saved on this device, but not in this shared board yet')
        : say(env, 'محفوظ على هذا الجهاز، ولم يصل إلى حسابك بعد', 'Saved on this device, but not in your account yet'),
    );
  } else toast(say(env, 'كل شيء محفوظ', 'Everything is saved'), { tone: 'ok', ms: 2000 });
}

export const BOARD_COMMANDS: Command[] = [
  {
    id: 'board-language', group: 'board', viewer: true,
    title: { ar: 'عرض اللوحة باللغة الأخرى', en: 'Show the board in the other language' },
    keywords: 'عربي إنجليزي ترجمة قلب عكس mirror arabic english translate rtl',
    shortcuts: [{ code: 'KeyL', shift: true }],
    run: (editor) => showBoardIn(editor, editor.getState().viewLang === 'ar' ? 'en' : 'ar'),
  },
  {
    id: 'rename', group: 'board', title: { ar: 'تغيير اسم اللوحة', en: 'Rename the board' }, keywords: 'عنوان تسمية title name',
    run: () => useShell.setState({ renaming: true }),
  },
  {
    id: 'save', group: 'board', title: { ar: 'حفظ الآن', en: 'Save now' }, keywords: 'مزامنة sync',
    shortcuts: [{ code: 'KeyS', mod: true }], run: saveNow,
  },
  {
    id: 'share', group: 'board', title: { ar: 'مشاركة…', en: 'Share…' }, keywords: 'رابط دعوة تعاون link invite',
    enabled: (_editor, env) => !!env.openShare, run: (_editor, env) => env.openShare?.(),
  },
  {
    id: 'history', group: 'board', title: { ar: 'سجل النسخ…', en: 'Version history…' }, keywords: 'استعادة قديم restore old',
    enabled: (_editor, env) => !!env.openHistory, run: (_editor, env) => env.openHistory?.(),
  },
  {
    id: 'connect-ai', group: 'board', title: { ar: 'ربط تطبيق ذكاء اصطناعي…', en: 'Connect an AI app…' }, keywords: 'كلود شات جي بي تي mcp claude chatgpt cursor assistant',
    enabled: (_editor, env) => !!env.connectAi, run: (_editor, env) => env.connectAi?.(),
  },
  {
    id: 'duplicate-board', group: 'board', viewer: true, title: { ar: 'إنشاء نسخة من اللوحة', en: 'Make a copy of the board' }, keywords: 'نسخ لوحاتي duplicate',
    enabled: (_editor, env) => !!env.duplicate, run: (_editor, env) => env.duplicate?.(),
  },
  {
    id: 'new-board', group: 'board', viewer: true, title: { ar: 'لوحة جديدة', en: 'New board' }, keywords: 'إنشاء create',
    enabled: (_editor, env) => !!env.newBoard, run: (_editor, env) => env.newBoard?.(),
  },
  {
    id: 'home', group: 'board', viewer: true, title: { ar: 'لوحاتي', en: 'My boards' }, keywords: 'رجوع الرئيسية back home',
    enabled: (_editor, env) => !!env.home, run: (_editor, env) => env.home?.(),
  },
  { id: 'settings', group: 'board', title: { ar: 'إعدادات اللوحة…', en: 'Board settings…' }, keywords: 'أسماء الحالات ورقة statuses names paper', run: opensPanel('settings') },
  {
    id: 'interface-language', group: 'board', viewer: true, title: { ar: 'واجهة البرنامج بالإنجليزية', en: 'Interface in Arabic' },
    keywords: 'لغة عربي language', run: (_editor, env) => setLang(env.lang === 'ar' ? 'en' : 'ar'),
  },
];

export const HELP_COMMANDS: Command[] = [
  { id: 'palette', group: 'help', viewer: true, title: { ar: 'كل الأوامر…', en: 'All commands…' }, shortcuts: [{ code: 'KeyK', mod: true }], quiet: true, run: opensPanel('palette') },
  {
    id: 'search', group: 'help', viewer: true, title: { ar: 'بحث في اللوحة…', en: 'Search the board…' }, keywords: 'إيجاد استبدال find replace',
    shortcuts: [{ code: 'KeyF', mod: true }], run: opensPanel('search'),
  },
  {
    id: 'help', group: 'help', viewer: true, title: { ar: 'مساعدة واختصارات', en: 'Help and shortcuts' }, keywords: 'لوحة المفاتيح keyboard',
    shortcuts: [{ code: 'Slash', shift: true, label: '?' }], run: opensPanel('help'),
  },
];

export const PRESENT_COMMANDS: Command[] = [
  {
    id: 'present', group: 'present', viewer: true, title: { ar: 'عرض تقديمي', en: 'Present' }, keywords: 'شرائح ملء الشاشة slides fullscreen',
    shortcuts: [{ code: 'KeyP', shift: true }], run: (editor) => editor.getState().set({ mode: 'present', selection: [], editing: null }),
  },
  { id: 'outline', group: 'present', viewer: true, title: { ar: 'محتوى اللوحة…', en: 'Board contents…' }, keywords: 'شرائح إطارات محتويات فهرس slides frames outline', run: opensPanel('outline') },
  { id: 'replay', group: 'present', viewer: true, title: { ar: 'إعادة الرسم خطوة بخطوة…', en: 'Replay the drawing…' }, keywords: 'فيديو تسجيل video record', run: opensPanel('replay') },
];
