const axios = require('axios');
async function check() {
  try {
    console.log('Hittin /health...');
    const res = await axios.get('http://localhost:3001/health', { timeout: 2000 });
    console.log('Success:', res.data);
  } catch (err) {
    console.error('FAILED:', err.message);
  }
}
check();
