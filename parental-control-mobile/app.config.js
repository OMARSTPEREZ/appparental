const fs = require('node:fs');
const {validate} = require('./configurar-firebase.cjs');
module.exports = ({config}) => {
  const file = './google-services.json';
  if (fs.existsSync(file)) {
    validate(JSON.parse(fs.readFileSync(file, 'utf8')));
    config.android.googleServicesFile = file;
  }
  return config;
};
