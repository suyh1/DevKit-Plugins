import { svgBox, svgTags, type Box } from '../../tool-ui/vector';

export function diagramInfo(svg: string) {
  let box: Box | undefined,
    flowchart = false,
    nodes = 0,
    edges = 0;
  for (const tag of svgTags(svg)) {
    box ??= svgBox(tag);
    const classes = tag.attrs.get('class')?.split(/\s+/);
    // ER diagrams also have g.node, but relationships are not flowchart
    // links. Never infer a zero edge count from a different diagram's CSS.
    if (tag.name === 'svg')
      flowchart =
        !!classes?.includes('flowchart') || !!tag.attrs.get('aria-roledescription')?.startsWith('flowchart');
    if (tag.name === 'g' && classes?.includes('node')) nodes++;
    else if (tag.name === 'path' && classes?.includes('flowchart-link')) edges++;
  }
  return { box: box ?? { width: 640, height: 360 }, nodes: flowchart ? nodes : 0, edges: flowchart ? edges : 0 };
}

// The displayed zoom multiplies the fitted size. All diagrams retain
// padding for arrows and panning. Tall branches use more of the viewport.
export function diagramSize(box: Box, host: Box, zoom: number, full: boolean, branched = false) {
  const aspect = box.width / box.height;
  const wide = host.width >= 800;
  // Reserve room for the source controls, graph toolbar and compact switch.
  const maximum = full ? Math.max(165, host.height - 120) : Math.max(165, Math.min(host.height - 365, 860));
  const width = Math.max(
    1,
    Math.min(host.width * (full ? 0.94 : wide ? (branched ? 0.94 : 0.71) : 0.9), (maximum - 54) * aspect),
  );
  const height = Math.max(1, Math.min(maximum, width / aspect));
  const canvas = full ? maximum : Math.max(165, Math.min(maximum, Math.round(height + (wide ? 76 : 46))));
  return { width: Math.round((width * zoom) / 100), height: Math.round((height * zoom) / 100), canvas };
}

export function diagramError(error: string | undefined, source: string) {
  const line = Number(error?.match(/\bline\s*:?\s*(\d+)\b/i)?.[1]);
  if (!(line > 0)) return;
  let offset = 0;
  for (let i = 1; i < line; i++) {
    const newline = source.indexOf('\n', offset);
    // Mermaid appends a terminating newline and can report the next line
    // for an incomplete final token. Point back to the last real input line.
    if (newline < 0) return i === line - 1 ? { line: i, offset } : undefined;
    offset = newline + 1;
  }
  return { line, offset };
}
