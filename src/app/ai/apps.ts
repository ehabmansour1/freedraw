import type { Lang } from '@/engine/types';

/** How each AI app is told about freedraw. The names of buttons are those of the app, so they stay in English. */

type Say = Record<Lang, string>;

export interface AiAppGuide {
  id: string;
  name: string;
  /** Opens the app with everything filled in. */
  link?: { href: string; label: Say };
  steps: Say[];
  /** To copy: a command or a piece of a settings file. */
  code?: { text: string; label: Say };
  note?: Say;
}

const NAME = 'freedraw';

export function guidesFor(url: string): AiAppGuide[] {
  const q = encodeURIComponent;
  const config = JSON.stringify({ mcpServers: { [NAME]: { url } } }, null, 2);
  return [
    {
      id: 'claude',
      name: 'Claude',
      link: {
        href: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${NAME}&connectorUrl=${q(url)}`,
        label: { ar: 'أضفه إلى Claude', en: 'Add it to Claude' },
      },
      steps: [
        { ar: 'اضغط الزر، أو افتح Customize ثم Connectors واختر Add custom connector.', en: 'Press the button, or open Customize, then Connectors, and choose Add custom connector.' },
        { ar: 'تأكد من العنوان ثم اضغط Add، وبعدها Connect.', en: 'Check the address, press Add, then Connect.' },
        { ar: 'سجّل دخولك إلى رسم حُر واضغط «السماح».', en: 'Sign in to freedraw and press Allow.' },
      ],
      note: {
        ar: 'يعمل بعدها في الموقع وتطبيقات الجوال والحاسوب. في حسابات الشركات يضيفه مسؤول الحساب أولًا.',
        en: 'It then works on the web, on phones and on computers. In company accounts an owner has to add it first.',
      },
    },
    {
      id: 'chatgpt',
      name: 'ChatGPT',
      link: { href: 'https://chatgpt.com/plugins', label: { ar: 'افتح إضافات ChatGPT', en: 'Open plugins in ChatGPT' } },
      steps: [
        { ar: 'في موقع ChatGPT على الحاسوب افتح صفحة Plugins، واضغط علامة الزائد ثم Add custom MCP server.', en: 'On the ChatGPT website open the Plugins page, press the plus sign, then Add custom MCP server.' },
        { ar: 'اكتب الاسم freedraw، والصق العنوان في Server URL.', en: 'Enter the name freedraw and paste the address into Server URL.' },
        { ar: 'أكمل الإنشاء، ثم سجّل دخولك إلى رسم حُر واضغط «السماح».', en: 'Finish creating it, then sign in to freedraw and press Allow.' },
        { ar: 'في المحادثة اكتب @ واختر freedraw.', en: 'In a chat type @ and choose freedraw.' },
      ],
      note: { ar: 'قد لا يظهر هذا الخيار في كل اشتراكات ChatGPT.', en: 'Not every ChatGPT plan may offer this.' },
    },
    {
      id: 'claude-code',
      name: 'Claude Code',
      code: { text: `claude mcp add --transport http --scope user ${NAME} ${url}`, label: { ar: 'انسخ الأمر', en: 'Copy the command' } },
      steps: [
        { ar: 'نفّذ الأمر في الطرفية.', en: 'Run the command in your terminal.' },
        { ar: 'افتح Claude Code واكتب ‎/mcp ثم اختر freedraw وسجّل دخولك.', en: 'Open Claude Code, type /mcp, choose freedraw and sign in.' },
      ],
    },
    {
      id: 'cursor',
      name: 'Cursor',
      code: { text: config, label: { ar: 'انسخ الإعداد', en: 'Copy the settings' } },
      steps: [
        { ar: 'ضع هذا في الملف ‎~/.cursor/mcp.json', en: 'Put this into the file ~/.cursor/mcp.json' },
        { ar: 'افتح إعدادات MCP في Cursor واضغط Connect بجانب freedraw.', en: 'Open the MCP settings of Cursor and press Connect beside freedraw.' },
      ],
    },
    {
      id: 'vscode',
      name: 'VS Code',
      link: {
        href: `vscode:mcp/install?${q(JSON.stringify({ name: NAME, type: 'http', url }))}`,
        label: { ar: 'أضفه إلى VS Code', en: 'Add it to VS Code' },
      },
      steps: [
        { ar: 'اضغط الزر، أو اختر MCP: Add Server من لوحة الأوامر ثم HTTP والصق العنوان.', en: 'Press the button, or choose MCP: Add Server from the command palette, then HTTP, and paste the address.' },
        { ar: 'عند أول استخدام يطلب منك تسجيل الدخول والسماح.', en: 'The first time it is used, it asks you to sign in and allow it.' },
      ],
    },
    {
      id: 'codex',
      name: 'Codex',
      code: { text: `codex mcp add ${NAME} --url ${url}\ncodex mcp login ${NAME}`, label: { ar: 'انسخ الأمرين', en: 'Copy the commands' } },
      steps: [{ ar: 'نفّذ الأمرين في الطرفية، ثم اسمح له من المتصفح.', en: 'Run both commands in your terminal, then allow it in the browser.' }],
    },
    {
      id: 'other',
      name: '',
      steps: [
        {
          ar: 'كل تطبيق يقبل خادم MCP عن بُعد (HTTP) مع تسجيل الدخول OAuth يعمل. أعطه العنوان في أعلى الصفحة، ولا تحتاج مفتاحًا.',
          en: 'Any app that takes a remote MCP server (HTTP) with OAuth sign-in will do. Give it the address at the top of this page. No key is needed.',
        },
      ],
    },
  ];
}

/** Things to say to it, as people say them. */
export const EXAMPLES: Say[] = [
  { ar: 'ارسم لي مخطط سير طلب الإجازة: من يقدّمه، من يوافق، ومتى يُرفض.', en: 'Draw how a leave request moves: who files it, who approves it, and when it is refused.' },
  { ar: 'حوّل ملاحظات هذا الاجتماع إلى خريطة ذهنية في لوحة جديدة.', en: 'Turn the notes of this meeting into a mind map on a new board.' },
  { ar: 'افتح لوحة خطة الإطلاق، وعلّم ما انتهى منها، وأخبرني ماذا بقي.', en: 'Open my launch plan board, mark what is done and tell me what is left.' },
  { ar: 'أضف الترجمة الإنجليزية إلى كل نصوص هذه اللوحة.', en: 'Add the Arabic translation to every text on this board.' },
  { ar: 'جهّز عرضًا تقديميًا من هذه اللوحة، وقلّب الشرائح وأنا أشرح.', en: 'Prepare a presentation from this board, and turn the slides while I talk.' },
  { ar: 'رتّب هذه اللوحة، ثم أعطني رابطًا للقراءة فقط وصورة منها.', en: 'Tidy this board, then give me a view-only link and a picture of it.' },
];
