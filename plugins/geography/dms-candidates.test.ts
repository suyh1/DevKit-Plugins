import { describe, expect, it } from 'vitest';
import { geoDefaults } from './geo-config';
import { extractCoordinates, geographyTransform, type GeoResult } from './geography';

const unusual = '116※23¤28.68§，39※54¤27§';
const standard = '116°23′28.68″E,39°54′27″N';

describe('DMS candidates in pasted text', () => {
  it.each([
    unusual,
    '116※23¤28.68，39※54¤27',
    '116d23m28.68s,39d54m27s',
    'E116 23 28.68, N39 54 27',
    'E116※◇23✱28.68⁂, N39✧54¤¶27§',
    '116#23@28.68! 39#54@27!',
    '116。23’28.68”，39。54’27”',
    '116.23′28.68″,39.54′27″',
    '116。23。28.68。，39。54。27。',
    '东经116;;23;;28.68;; 北纬39;;54;;27;;',
    '116🧭23🚩28.68⧊E 39🎯54📝27✶N',
    'E116(*)23(#)28.68(&), N39(*)54(#)27(&)',
    '东经116锟23斤28.68拷，北纬39锟54斤27拷',
    '116*23*28.68*,39*54*27*',
    '116※23¤28.68§E / 39※54¤27§N',
    '经度：116°23′28.68，纬度：39°54′27',
    '116°23′28.68″E,39◇54¤27§N',
  ])('accepts distinctive separators or explicit coordinates in %s', source => {
    const { points, issues } = extractCoordinates(source, geoDefaults);
    expect(issues).toEqual([]);
    expect(points).toHaveLength(1);
    expect(points[0].lon).toBeCloseTo(116.3913, 10);
    expect(points[0].lat).toBeCloseTo(39.9075, 10);
  });

  it('keeps original fields and CRLF source lines when the worker resolves direction and order', async () => {
    const rawLon = '西經１１６※※２３¤２８．６８§§';
    const rawLat = '３９∘５４◇◇２７〃Ｓ';
    const first = `${rawLat}，${rawLon}`;
    const second = '31※15¤0§，121※30¤0§';
    const text = `📌 测绘记录\r\n点位甲：${first}。\r\n\r\n点位乙：${second}。`;
    const result: GeoResult = JSON.parse(await geographyTransform(text, {
      ...geoDefaults, mode: 'extract', inputOrder: 'lat-lon',
    }));
    expect(result.issues).toEqual([]);
    expect(result.points).toMatchObject([
      { line: 2, source: first, rawLon, rawLat },
      { line: 4, source: second, lon: 121.5, lat: 31.25 },
    ]);
    expect(result.points[0].lon).toBeCloseTo(-116.3913, 10);
    expect(result.points[0].lat).toBeCloseTo(-39.9075, 10);
  });

  it.each(['116 23 28.68, 39 54 27', '116⁰23′28.68,39⁰54′27', '116:23:28,39:54:27',
    '116/23/28.68,39/54/27', '116X23Y28.68Z，39X54Y27Z', '12�30�00,13�30�00'])(
    'leaves an ambiguous unlabelled pair for review without consuming the next record: %s', source => {
      const { points, issues } = extractCoordinates(`记录\n${source}\n${standard}`, geoDefaults);
      expect(points).toMatchObject([{ line: 3, source: standard }]);
      expect(issues).toMatchObject([{ line: 2, source, reason: expect.stringMatching(/\S/) }]);
    },
  );

  it('does not include station numbers or adjacent directions in a coordinate', () => {
    for (const prefix of ['点位1：', '测站 13 ', '3# ']) {
      expect(extractCoordinates(prefix + unusual, geoDefaults).points)
        .toMatchObject([{ source: unusual, lon: 116.3913, lat: 39.9075 }]);
    }
    expect(extractCoordinates('E116 23 28.68 S39 54 27', geoDefaults).points)
      .toMatchObject([{ lon: 116.3913, lat: -39.9075 }]);
  });

  it('keeps the exact geographic limits and respects the hemisphere at zero degrees', () => {
    const result = extractCoordinates('180※00¤00§W,90※00¤00§S\n0※30¤0§W,0※15¤0§S', geoDefaults);
    expect(result.issues).toEqual([]);
    expect(result.points).toMatchObject([{ lon: -180, lat: -90 }, { lon: -0.5, lat: -0.25 }]);
  });

  it.each([
    '180※0¤0.01§E,39※0¤0§N',
    '116※0¤0§E,90※0¤0.01§N',
    '116※60¤0§E,39※0¤0§N',
    '116※0¤0§E,39※0¤60§N',
    '-116※0¤0§E,39※0¤0§N',
    '116※0¤0§E,39※0¤0§W',
    '116※0¤0§E',
  ])('isolates a bad or incomplete record from a complete following line: %s', bad => {
    const next = '117※15¤0§E,40※30¤0§N';
    const { points, issues } = extractCoordinates(`${bad}\n${next}`, geoDefaults);
    expect(points).toMatchObject([{ line: 2, source: next, lon: 117.25, lat: 40.5 }]);
    expect(issues).toMatchObject([{ line: 1, source: bad, reason: expect.stringMatching(/\S/) }]);
  });

  it('ignores times, dates, versions, network addresses and logs while keeping a valid record', () => {
    const lines = [
      '12:30:45,13:31:46',
      '12∶30∶45,13∶31∶46',
      '2025-01-01T20:59:23.400+00:00',
      '2025-02-18 12:30:45，2026-03-19 13:31:46',
      '12/11/10, 09/08/07',
      '版本 v1.2.3, v4.5.6',
      '10.20.30.40, 10.20.30.41',
      '[WARN] 2026-12-22T12:03:04.125Z src=10.1.1.1:22 dst=10.1.1.2:443',
      unusual,
    ];
    const result = extractCoordinates(lines.join('\n'), geoDefaults);
    expect(result.issues).toEqual([]);
    expect(result.points).toMatchObject([{ line: lines.length, source: unusual }]);
  });

  it('keeps multiple pairs on one line but never pairs angles across prose or paragraphs', () => {
    const text = `甲：${unusual}；乙：${standard}。\n116※0¤0§E 其他记录 39※0¤0§N\n\n116※0¤0§E\n\n39※0¤0§N`;
    const { points } = extractCoordinates(text, geoDefaults);
    expect(points).toMatchObject([{ line: 1, source: unusual }, { line: 1, source: standard }]);
  });

  it('deduplicates across spellings only when requested and before display rounding', () => {
    const nearby = '116※23¤28.680001§，39※54¤27§';
    const text = [unusual, standard, nearby].join('\n');
    expect(extractCoordinates(text, geoDefaults).points).toHaveLength(3);
    const result = extractCoordinates(text, { ...geoDefaults, dedupe: 'on' });
    expect(result.removed).toBe(1);
    expect(result.points).toMatchObject([{ line: 1, source: unusual }, { line: 3, source: nearby }]);
  });

  it('counts standard and inferred angles together before removing duplicates', () => {
    const text = `${standard}\n${unusual}\n`.repeat(2500);
    const options = { ...geoDefaults, dedupe: 'on' };
    const result = extractCoordinates(text, options);
    expect(result.points).toHaveLength(1);
    expect(result.removed).toBe(4999);
    expect(() => extractCoordinates(text + unusual, options)).toThrow(/10,000|5,000/);
  });
});
