import { XmlDocument, ParseOption, XsdValidator, XmlLibError } from 'libxml2-wasm';
import { register } from '../../sdk/tool';

class Unsupported extends Error {}
const rowLimit = 80;
const textLimit = 240;
const excerpt = (value: string) => value.slice(0, textLimit).replace(/[\uD800-\uDBFF]$/, '');
const schemaNs = 'http://www.w3.org/2001/XMLSchema';

function preflight(s: string, schema: boolean) {
  if (!s.trim() || s.length > (schema ? 150000 : 500000))
    throw new Unsupported(schema ? '请输入 15 万字符内的 XSD。' : '请输入 50 万字符内的 XML。');
  if (s.includes('\0') || /<!DOCTYPE|<!ENTITY/i.test(s)) throw new Unsupported('禁用 DTD、实体声明和空字符。');
  const doc = XmlDocument.fromString(s, {
    option: ParseOption.XML_PARSE_NO_XXE | ParseOption.XML_PARSE_NONET,
  });
  try {
    if (doc.get('/*'.repeat(97))) throw new Unsupported('元素嵌套超过 96 层。');
    if (doc.get('//*[namespace-uri()="http://www.w3.org/2001/XInclude"]'))
      throw new Unsupported('不支持 XInclude，请使用自包含文档。');
    if (doc.get('//*[@*[local-name()="schemaLocation" or local-name()="noNamespaceSchemaLocation"]]'))
      throw new Unsupported('未读取外部 Schema。请移除外部引用，并在本页选择自包含 XSD。');
    if (schema) {
      if (!doc.get('/*[local-name()="schema" and namespace-uri()="' + schemaNs + '"]'))
        throw new Unsupported('根节点必须为 W3C XML Schema 命名空间的 schema 元素。');
      const blocked = [
        'include',
        'import',
        'redefine',
        'override',
        'assert',
        'assertion',
        'alternative',
        'openContent',
        'defaultOpenContent',
        'explicitTimezone',
      ];
      const test = blocked.map((x) => 'local-name()="' + x + '"').join(' or ');
      if (
        doc.get('//*[namespace-uri()="' + schemaNs + '" and (' + test + ')]') ||
        doc.get('/*[starts-with(@version,"1.1")]') ||
        doc.get(
          '//*[@*[namespace-uri()="http://www.w3.org/2007/XMLSchema-versioning" and local-name()="minVersion" and number(.)>1]]',
        )
      )
        throw new Unsupported('只支持自包含 XSD 1.0，不能使用导入、包含或 1.1 扩展。');
    }
    return doc;
  } catch (error) {
    doc.dispose();
    throw error;
  }
}
type ReviewContext = {
  target?: string;
  element?: string;
  namespace?: string;
  declared?: boolean;
  definitions?: { name: string; type: string; line: number }[];
  diagnostics: string[];
  shortened: number[];
  total?: number;
  unsupported?: boolean;
};

function validate(xml: string, xsd: string, context?: ReviewContext) {
  let step = 'XSD',
    schema: XmlDocument | undefined,
    validator: XsdValidator | undefined,
    input: XmlDocument | undefined;
  const rows: (string | number)[][] = [];
  let shortened = 0;
  let xmlValidated = false;
  let scope = '',
    unsupported = false,
    total = 0;
  try {
    schema = preflight(xsd, true);
    const target = String(schema.eval('string(/*/@targetNamespace)'));
    scope = 'XSD 1.0 · 无外部依赖 · 目标命名空间 ' + (target || '无') + ' · ';
    validator = XsdValidator.fromDoc(schema);
    if (context) context.target = target;
    step = 'XML';
    input = preflight(xml, false);
    scope +=
      'XML 根元素 ' +
      String(input.eval('name(/*)')) +
      ' · 命名空间 ' +
      (String(input.eval('namespace-uri(/*)')) || '无') +
      ' · ';
    if (context) {
      const ns = { xs: schemaNs };
      context.element = String(input.eval('local-name(/*)'));
      context.namespace = String(input.eval('namespace-uri(/*)'));
      context.declared = schema
        .find('/*/xs:element[@name]', ns)
        .some((node) => node.get('@name')?.content === context.element);
      context.definitions = schema.find('//xs:element[@name]', ns).map((node) => ({
        name: node.get('@name')?.content ?? '',
        type: node.get('@type')?.content ?? '',
        line: node.line,
      }));
    }
    xmlValidated = true;
    validator.validate(input);
  } catch (e) {
    unsupported = e instanceof Unsupported;
    total = e instanceof XmlLibError ? e.details.length : 1;
    if (e instanceof XmlLibError && e.details.length) {
      let remaining = 500000;
      for (const d of e.details.slice(0, rowLimit)) {
        const raw = d.message.trim();
        if (raw.length > textLimit) shortened++;
        rows.push([step, d.line, d.col, d.xpath ?? '', excerpt(raw)]);
        if (context) {
          // Keep the existing bounded export. Full messages belong only to
          // the current validation view, with a shared in-memory limit.
          if (raw.length > remaining) {
            context.shortened.push(rows.length - 1);
            context.diagnostics.push(excerpt(raw) + '…');
          } else {
            context.diagnostics.push(raw);
            remaining -= raw.length;
          }
        }
      }
    } else {
      const raw = e instanceof Error ? e.message : '离线引擎异常，请缩小文档或检查插件资源。';
      total = 1;
      if (raw.length > textLimit) shortened++;
      if (raw.length <= 500000) context?.diagnostics.push(raw);
      else context?.shortened.push(0);
      rows.push([step, 0, 0, '', excerpt(raw)]);
    }
  } finally {
    input?.dispose();
    validator?.dispose();
    schema?.dispose();
  }
  if (context) {
    context.total = Math.max(total, rows.length);
    context.unsupported = unsupported;
  }
  return {
    total,
    retained: rows.length,
    shortened,
    truncated: total > rows.length || shortened > 0,
    limits: { rows: rowLimit, messageLength: textLimit },
    xmlValidated,
    summary: unsupported
      ? step + ' 未验证 · 输入超出支持范围'
      : rows.length
        ? step === 'XSD'
          ? 'XSD 无法编译或含不支持的特性'
          : 'XML 未通过校验'
        : 'XML 符合本地 XSD',
    message:
      scope +
      (step === 'XSD' ? 'XML 未运行。' : '') +
      (total > rows.length ? '共 ' + total + ' 项，仅保留前 ' + rows.length + ' 项。' : '诊断 ' + rows.length + ' 项。') +
      (shortened ? shortened + ' 条诊断仅保留前 ' + textLimit + ' 个字符位置。' : '') +
      '行号为 0 表示无法定位。',
    columns: ['文档', '行号', '列号', '节点', '诊断'],
    rows,
    lineColumn: 1,
    secondaryName: 'XSD',
  };
}
export function verify(xml: string, xsd: string) {
  return validate(xml, xsd);
}
export function review(xml: string, xsd: string) {
  const context: ReviewContext = { diagnostics: [], shortened: [] };
  const report = validate(xml, xsd, context);
  return { ...report, context, export: JSON.stringify(report, null, 2) };
}
register(['xsd-check'], ({ input, options }) => JSON.stringify(review(input, options.target ?? '')));
