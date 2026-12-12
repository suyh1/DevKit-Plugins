// Apply identical mutations to the descriptor validator and the actual host.
export function toolContractCases(item) {
  const [a, b, ...rest] = item.tools;
  return [
    ['same order', item.tools, true],
    ['permutation', [b, a, ...rest], false],
    ['missing', [a, ...rest], false],
    ['duplicate', [a, a, ...rest], false],
    ['extra', [...item.tools, 'extra-tool'], false],
  ].map(([name, tools, valid]) =>
    ({ name, valid, value: { ...item, contributes: { ...item.contributes, tools } } }));
}
