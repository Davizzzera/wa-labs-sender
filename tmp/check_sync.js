const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: 'c:/Users/User/OneDrive/Desktop/SISTEMAS/WA LABS SENDER/.env.local' });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

async function checkSync() {
  console.log('Checking Contacts...');
  const { data: contacts } = await supabase.from('contacts').select('id, remote_id, name').limit(5);
  console.log('Last 5 Contacts:', JSON.stringify(contacts, null, 2));

  console.log('Checking Messages...');
  const { data: messages } = await supabase.from('messages').select('id, contact_id, body, timestamp').order('timestamp', { ascending: false }).limit(5);
  console.log('Last 5 Messages:', JSON.stringify(messages, null, 2));
  
  if (messages && messages.length > 0 && contacts && contacts.length > 0) {
      const match = contacts.find(c => c.id === messages[0].contact_id);
      console.log('Match Found for latest message?', !!match);
  }
}

checkSync();
