const baseConfig = require('@openedx/frontend-build/config/webpack.dev.config');

// frontend-build excludes node_modules with a forward-slash regex. Webpack
// matches that regex against resolver paths, which use backslashes on Windows,
// so babel-loader transpiles node_modules. @tanstack/query-core's modern
// build uses class private methods that this Babel config does not support.
const rules = baseConfig.module.rules.map((rule) => {
  const loader = rule.use && rule.use.loader;
  if (loader === 'babel-loader' && rule.exclude instanceof RegExp) {
    return { ...rule, exclude: /node_modules[\\/](?!@(open)?edx)/ };
  }
  return rule;
});

module.exports = {
  ...baseConfig,
  module: { ...baseConfig.module, rules },
  devServer: { ...baseConfig.devServer, allowedHosts: 'all' },
};
