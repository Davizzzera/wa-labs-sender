const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function check8486() {
  console.log('Searching for contacts containing "84860317"...');
  const { data: contacts, error } = await supabase
    .from('contacts')
    .select('id, remote_id, name, instance_id')
    .ilike('remote_id', '%84860317%');
    
  if (error) {
      console.error('Error searching contacts:', error);
      return;
  }
  
  console.log('Matching Contacts:', JSON.stringify(contacts, null, 2));

  // Also check messages for these contacts
  if (contacts && contacts.length > 0) {
      const ids = contacts.map(c => c.id);
      const { data: msgs } = await supabase
        .from('messages')
        .select('contact_id, body, timestamp, from_me')
        .in('contact_id', ids)
        .order('timestamp', { ascending: false })
        .limit(10);
      console.log('Recent messages for these contacts:', JSON.stringify(msgs, null, 2));
  }
}

check8486();
