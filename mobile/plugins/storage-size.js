const { withGradleProperties } = require('expo/config-plugins')

/** AsyncStorage on Android stops saving at 6 MB in total by default. */
module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults.push({ type: 'property', key: 'AsyncStorage_db_size_in_MB', value: '64' })
    return c
  })
