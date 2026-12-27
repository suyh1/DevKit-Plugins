export type RunbookParam = { name: string; label: string; defaultValue: string; required: boolean };
export type Runbook = {
  revision?: string;
  paramCount?: number;
  id: string;
  name: string;
  category: string;
  risk: 'low' | 'medium' | 'high';
  description: string;
  template: string;
  params: RunbookParam[];
  updatedAt: string;
};

const placeholders = /\{\{\s*([\w.-]+)\s*\}\}/g;

export function templateParts(template: string) {
  const result: { text: string; name?: string; start: number }[] = [];
  let start = 0;
  for (const match of template.matchAll(placeholders)) {
    if (match.index > start) result.push({ text: template.slice(start, match.index), start });
    result.push({ text: match[0], name: match[1], start: match.index });
    start = match.index + match[0].length;
  }
  if (start < template.length) result.push({ text: template.slice(start), start });
  return result;
}

export function extractTemplateParams(template: string) {
  return [...new Set(templateParts(template).flatMap((part) => (part.name ? [part.name] : [])))];
}

export function selectedParam(template: string, start: number, end: number) {
  return (
    templateParts(template).find((part) => part.name && part.start <= start && end <= part.start + part.text.length)?.name || ''
  );
}

export function protectedValue(parameter: Pick<RunbookParam, 'name' | 'label'>) {
  return /口令|令牌|密钥|密码|凭据|秘钥|授权码|password|passphrase|secret|token|credential|api[._-]?key|private[._-]?key|auth[._-]?key|(^|[-_.])(pwd|pass|key)($|[-_.])/i.test(
    parameter.name + '_' + parameter.label,
  );
}

export function parameterValue(parameter: RunbookParam, value: string) {
  return !value ? '未填写' : protectedValue(parameter) ? '••••••' : value;
}
