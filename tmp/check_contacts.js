const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function check() {
  const { data, error } = await supabase.from('contacts').select('remote_id, name').limit(100);
  if (error) { console.error(error); return; }
  data.forEach(c => {
    console.log(`ID: ${c.remote_id} | Name: ${c.name}`);
  });
}

check();
