module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    githubClientId: process.env.EXPO_PUBLIC_GITHUB_CLIENT_ID || ''
  }
});
