import { expect, it } from 'vitest';
import { diagramError, diagramInfo, diagramSize } from './geometry';

it('counts generated flowchart elements without interpreting markup in comments and labels', () => {
  const svg = `<svg class="flowchart" width="100%" viewBox="-15 -8 440.25 90">
    <g class="node default" data-label="A > B" />
    <g class='node default'></g>
    <path class="edge-thickness-normal edge-pattern-solid flowchart-link" />
    <path class="arrowMarkerPath" />
    <g class="nodeLabel"><text>&lt;g class="node"&gt;</text></g>
    <!-- <g class="node" /> -->
    <style><![CDATA[ <g class="node"> ]]></style>
  </svg>`;
  expect(diagramInfo(svg)).toEqual({ box: { width: 440.25, height: 90 }, nodes: 2, edges: 1 });
});

it('fits wide and tall charts before applying the selected scale', () => {
  const host = { width: 1050, height: 1080 };
  const short = diagramSize({ width: 430, height: 70 }, host, 100, false);
  const long = diagramSize({ width: 690, height: 590 }, host, 100, false);
  expect(long.canvas).toBeGreaterThan(short.canvas);
  expect(long.height).toBeLessThan(long.canvas);
  expect(long.width).toBeLessThan(host.width);
  const compact = diagramSize({ width: 690, height: 590 }, { width: 840, height: 720 }, 100, false);
  expect(compact.canvas).toBeLessThanOrEqual(355);
  const zoom = diagramSize({ width: 430, height: 70 }, host, 250, false);
  expect(zoom.canvas).toBe(short.canvas);
  expect(zoom.width).toBeGreaterThan(host.width);
  expect(Math.abs(zoom.width / zoom.height - 430 / 70)).toBeLessThan(0.02);
});

it('links the reported input line only when it belongs to the current source', () => {
  const source = 'flowchart LR\n  A --> B\n  B --[';
  expect(diagramError('Parse error on line 3:', source)).toEqual({
    line: 3,
    offset: source.lastIndexOf('\n') + 1,
  });
  expect(diagramError('Parse error on line 4:', source)?.line).toBe(3);
  expect(diagramError('Parse error on line 7:', source)).toBeUndefined();
  expect(diagramError('offline only', source)).toBeUndefined();
});

it('does not present entity diagram relationships as zero flowchart links', () => {
  const svg =
    '<svg class="erDiagram" viewBox="0 0 360 160"><g class="node"/><path class="relationshipLine"/></svg>';
  expect(diagramInfo(svg)).toEqual({ box: { width: 360, height: 160 }, nodes: 0, edges: 0 });
});
