const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();
require('dotenv').config({ path: './.env.local' });

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

async function check() {
  const num = '984860317'; // base8 or partial match
  console.log(`Searching for contacts with: ${num}`);
  
  const { data, error } = await supabase
    .from('contacts')
    .select('*')
    .ilike('remote_id', `%${num}%`);

  if (error) {
    console.error('Error:', error.message);
    return;
  }

  console.log(`Found ${data.length} contacts:`);
  data.forEach(c => {
    console.log(`ID: ${c.id} | JID: ${c.remote_id} | Instance: ${c.instance_id} | Name: ${c.name}`);
  });
}
check();
