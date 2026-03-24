const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function check() {
  console.log('Searching for groups...');
  const { data, error } = await supabase.from('contacts').select('remote_id, name');
  if (error) { console.error(error); return; }
  
  const groups = data.filter(c => c.remote_id.includes('@g.us') || c.remote_id.startsWith('120363'));
  if (groups.length === 0) {
    console.log('No groups found in remote_id search.');
  } else {
    groups.forEach(c => console.log(`Group Found - ID: ${c.remote_id} | Name: ${c.name}`));
  }
}

check();
