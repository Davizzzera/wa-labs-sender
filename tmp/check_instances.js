const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

async function check() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  
  const { data: insts, error } = await supabase.from('instances').select('*');
  console.log('\n=== INSTANCES TABLE ===');
  if (error) console.error(error);
  else insts.forEach(i => console.log(`  ${i.id} | ${i.name} | ${i.status} | phone: ${i.number}`));
  
  const { count } = await supabase.from('contacts').select('id', { count: 'exact' });
  console.log(`\nTotal Contacts: ${count}`);
}

check();
