import { XmlDocument, ParseOption, XsdValidator, XmlLibError } from 'libxml2-wasm';
import { register } from '../../sdk/tool';

function preflight(s: string, schema: boolean) {
  if (!s.trim() || s.length > (schema ? 150000 : 500000))
    throw Error(schema ? '请输入 15 万字符内的 XSD。' : '请输入 50 万字符内的 XML。');
  if (
    /<!DOCTYPE|<!ENTITY|(?:\b|:)schemaLocation\s*=|noNamespaceSchemaLocation|http:\/\/www.w3.org\/2001\/XInclude/i.test(
      s,
    )
  )
    throw Error('禁用 DTD、外部依赖、实体声明与 XInclude。');
  if (
    schema &&
    (/<\s*(?:[^\s:<>]+:)?(?:import|include|redefine|override|assert|alternative|openContent|defaultOpenContent)(?=\s|\/?>)/i.test(
      s,
    ) ||
      /\bversion\s*=\s*['"]1\.1/.test(s))
  )
    throw Error('只支持自包含 XSD 1.0，不能使用导入、包含或 1.1 扩展。');
  const document = XmlDocument.fromString(s, { option: ParseOption.XML_PARSE_NO_XXE | ParseOption.XML_PARSE_NONET });
  try {
    if (document.get('/*'.repeat(97))) throw Error('元素嵌套超过 96 层。');
    if (document.get('//*[namespace-uri()="http://www.w3.org/2001/XInclude"]'))
      throw Error('不支持 XInclude，请使用自包含文档。');
    return document;
  } catch (error) {
    document.dispose();
    throw error;
  }
}
export function verify(xml: string, xsd: string) {
  let step = 'XSD',
    schema: XmlDocument | undefined,
    validator: XsdValidator | undefined,
    input: XmlDocument | undefined;
  const rows: (string | number)[][] = [];
  let scope = '';
  try {
    schema = preflight(xsd, true);
    const target = String(schema.eval('string(/*/@targetNamespace)'));
    scope = 'XSD 1.0 · 目标命名空间 ' + (target || '无') + ' · ';
    validator = XsdValidator.fromDoc(schema);
    step = 'XML';
    input = preflight(xml, false);
    validator.validate(input);
  } catch (e) {
    if (e instanceof XmlLibError && e.details.length) {
      for (const d of e.details.slice(0, 80))
        rows.push([step, d.line, d.col, d.xpath ?? '', d.message.trim().slice(0, 240)]);
    } else
      rows.push([
        step,
        0,
        0,
        '',
        e instanceof Error ? e.message : '离线引擎异常，请缩小文档或检查插件资源。',
      ]);
  } finally {
    input?.dispose();
    validator?.dispose();
    schema?.dispose();
  }
  return {
    summary: rows.length
      ? step === 'XSD'
        ? 'XSD 无法编译或含不支持的特性'
        : 'XML 未通过校验'
      : 'XML 符合本地 XSD',
    message: scope + '最多展示 80 项。行号为 0 表示无法定位。',
    columns: ['文档', '行号', '列号', '节点', '诊断'],
    rows,
    lineColumn: 1,
    secondaryName: 'XSD',
  };
}
register(['xsd-check'], ({ input, options }) => JSON.stringify(verify(input, options.target ?? '')));
