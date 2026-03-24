const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function cleanup() {
  console.log('Starting cleanup of group IDs...');
  const { data, error } = await supabase.from('contacts').select('id, remote_id');
  if (error) { console.error(error); return; }
  
  const toUpdate = data.filter(c => c.remote_id.startsWith('120363') && !c.remote_id.includes('@'));
  
  console.log(`Found ${toUpdate.length} groups to fix.`);
  
  for (const contact of toUpdate) {
    const newJid = `${contact.remote_id}@g.us`;
    console.log(`Updating ${contact.remote_id} -> ${newJid}`);
    const { error: updateError } = await supabase
      .from('contacts')
      .update({ remote_id: newJid })
      .eq('id', contact.id);
    
    if (updateError) console.error(`Error updating ${contact.id}:`, updateError.message);
  }
  
  console.log('Cleanup finished.');
}

cleanup();
