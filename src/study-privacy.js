import { studyText } from './assignment.js';

// A label and its value can be separate paragraphs in Word or separate OCR rows.
// Keep this state local to one file, and never rewrite the source or renumber rows.
const label = /(?:\b(?:password|passwd|pwd|authorization|cookie|session(?:id)?|(?:access[ _-]?|refresh[ _-]?)?token|api[ _-]?key|username|login|email|student[ _-]?id|user[ _-]?id)\b|密码|口令|学号|账号|帐号|用户名|登录名|工号|手机号|邮箱|姓名)["']?\s*[:=]\s*/iu;
const email = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u;
function classify(raw) {
  const line = raw.normalize('NFKC').trim();
  if (email.test(line)) return 'private';
  const field = label.exec(line);
  if (!field) return;
  const value = line.slice(field.index + field[0].length);
  // Preserve a token definition, not arbitrary token assignments.
  if (/^token\s*:/i.test(field[0]) && /^(?:表示|指的是|是指)/.test(value) && !label.test(value)) return;
  return value ? 'private' : 'pending';
}

export function studyRedactions(file) {
  let pending = false;
  const results = file.results.map(row => {
    const source = studyText(row);
    const kept = [];
    let changed = false;
    for (const line of source.split(/\r\n?|\n/)) {
      if (!line.trim()) { kept.push(line); continue; }
      const type = classify(line);
      if (pending || type) changed = true;
      else kept.push(line);
      pending = type === 'pending';
    }
    if (!changed) return row;
    const text = kept.join('\n');
    return { ...row, text, question: row.question ? { ...row.question, stem: text, options: [] } : undefined };
  });
  return { ...file, results };
}

export function checkOutbound(value) {
  // Search snippets can be JSON strings inside a larger prompt.
  const text = String(value).replace(/\\+[nrt]/g, '\n').replace(/\\+"/g, '"');
  if (text.split(/\r?\n/).some(classify))
    throw Error('内容含疑似登录字段或敏感信息，未发送。请移除后重试，或继续本地学习。');
}
