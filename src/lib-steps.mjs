// منطق مشترک «مرحله‌ها»: هم برای HowTo (سئو)، هم افزونه عکس مرحله، هم ابزار validate.
// مرحله = هر خط شماره‌دار (1. 2. ...) یا بلوک :::step[...] زیر سرفصل ## که کلمه «مراحل» دارد.
// شماره n در فرانت‌مَتر `steps` یعنی ترتیب مرحله از بالای همان بخش (۱، ۲، ۳ ... پشت‌سرهم، حتی اگر دو «روش» جدا باشد).
const plain = (s) => s.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

export function stepsOf(body = '') {
  const out = [];
  let inSteps = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^##\s/.test(line)) inSteps = /مراحل/.test(line);
    if (!inSteps) continue;
    const num = line.match(/^\d+\.\s+(.*)$/);
    const step = line.match(/^:{3,4}step\[(.*)\]\s*$/);
    if (num) out.push(plain(num[1]).slice(0, 160));
    else if (step) out.push(plain(step[1]));
  }
  return out;
}
