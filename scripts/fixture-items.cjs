// Read display data in isolated test scripts only. The actual host authenticates
// the original library and archive independently during every installation.
module.exports = function fixtureItems(library) {
  if (library?.schema !== 3 || library.type !== 'library')
    throw Error('Expected a V3 fixture library');
  return library.receipts.flatMap(group => group.plugins);
};
