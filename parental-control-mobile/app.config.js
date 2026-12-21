module.exports = ({ config }) => {
  return {
    ...config,
    name: 'Nexo SST',
    slug: 'nexo-sst',
    scheme: 'nexosst',
    icon: './assets/nexo-sst.png',
    splash: { ...config.splash, image: './assets/nexo-sst.png', backgroundColor: '#11634F' },
    android: {
      ...config.android,
      package: 'com.nexosst.portal',
      permissions: ['android.permission.INTERNET'],
      blockedPermissions: [
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_BACKGROUND_LOCATION',
      ],
      adaptiveIcon: { foregroundImage: './assets/nexo-sst.png', backgroundColor: '#11634F' },
    },
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.nexosst.portal',
      infoPlist: {},
    },
    web: { ...config.web, favicon: './assets/nexo-sst.png' },
    plugins: [],
    extra: undefined,
    owner: undefined,
  };
};
