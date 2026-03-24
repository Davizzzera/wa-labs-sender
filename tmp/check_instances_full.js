const axios = require('axios');
async function check() {
  try {
    console.log('Hittin /instances...');
    const res = await axios.get('http://localhost:3001/instances', { timeout: 10000 });
    console.log('Found:', JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error('FAILED:', err.message);
  }
}
check();
