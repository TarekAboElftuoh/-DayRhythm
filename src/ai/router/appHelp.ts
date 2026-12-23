/** Fixed answer to "what can you do?": every line is a feature the assistant really has a tool for. */
import { normalizePhrase } from '../egyptian/normalize';
import { renderHelp } from '../local/appHelpKb';

const CAN = '(?:تعرف|بتعرف|تقدر|بتقدر|ممكن|هتقدر|هتعرف)';
const DO = '(?:تعمل|تعملي|تعملهولي|تساعدني|تساعد|تنفذ)';
const APP = '(?: (?:في|جوه|ب|هنا|معايا|ليا))*(?: (?:ال)?(?:برنامج|تطبيق|ابلكيشن|app|dayrhythm))?(?: (?:ده|دا|دي))?';
const PATTERNS = [
  new RegExp(`^(?:(?:انت|هو|هو انت|طب|طيب|يسطا|قولي) )*${CAN} ${DO} (?:ليا |لي )?(?:ايه|اي)${APP}(?: (?:بالظبط|بالتفصيل))*$`, 'u'),
  new RegExp(`^(?:(?:انت|هو انت|طب|طيب|قولي) )*(?:(?:ايه|اي) اللي )${CAN} ${DO}(?:ه|هولي)?${APP}$`, 'u'),
  new RegExp(`^(?:(?:انت|طب|طيب|قولي) )*(?:${CAN} )?(?:ت|ب?ت)ساعدني (?:ازاي|في ايه|بايه|ب ايه)${APP}$`, 'u'),
  /^(?:(?:ايه|اي|قولي) )?(?:هي )?(?:امكانياتك|قدراتك|مميزاتك|مميزات البرنامج|مميزات التطبيق|خصايص البرنامج|وظايفك)(?: ايه)?$/u,
  /^(?:البرنامج|التطبيق) (?:ده|دا) (?:بيعمل|فيه|بيساعد في) ايه$/u,
  /^(?:help|مساعده|what can you do)$/u,
];

/** The same question inside a longer, annoyed or run-on message, unless the message opens with a command. */
const INSIDE = /(?:^| )(?:ب|ه)?(?:تقدر|تعرف) (?:تعمل|تعملي|تساعدني|تساعد|تنفذ)(?: ليا| لي)?(?: في)? (?:ايه|اي)(?= |$)/u;
const OPENS_COMMAND = /^(?:(?:ممكن|عايزك|عاوزك|لو سمحت) )*(?:ت|ا)?(?:ضيف|ضف|اضف|سجل|اعمل|اكتب|فكر|صحي|افتكر|احفظ|احجز|غير|عدل)(?:ني|لي)?(?= )/u;

export const asksForHelp = (text: string): boolean => {
  const clean = normalizePhrase(text);
  return PATTERNS.some((pattern) => pattern.test(clean)) || (INSIDE.test(clean) && !OPENS_COMMAND.test(clean));
};

export const APP_HELP = renderHelp('overview');
