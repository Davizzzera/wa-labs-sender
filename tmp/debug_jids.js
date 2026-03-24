const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function run() {
  const { data: contacts } = await supabase.from('contacts').select('id, remote_id, name').ilike('remote_id', '%84860317%');
  if (contacts) {
      contacts.forEach(c => {
          console.log(`ID: ${c.id} | JID: ${c.remote_id} | Name: ${c.name}`);
      });
  }
}
run();
